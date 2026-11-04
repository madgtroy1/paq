import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adoptSkill, findLooseSkills } from "./adopt";
import { applyFiles } from "./apply";
import { writeConfig } from "./config";
import { linkTarget } from "./links";
import { listPacks } from "./packs";
import { resolvePaths, type Paths } from "./paths";
import { renderHooks } from "./render";

let home: string;
let paths: Paths;

type Fixture = {
  skills?: string[];
  agents?: string[];
  mods?: string[];
  rules?: string;
  hooks?: Record<string, unknown>;
};

async function write(file: string, content: string): Promise<void> {
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, content);
}

async function makePack(name: string, fixture: Fixture = {}): Promise<string> {
  const dir = join(paths.packs, name);
  await write(join(dir, "pack.json"), JSON.stringify({ description: `${name} pack` }));
  for (const skill of fixture.skills ?? []) await write(join(dir, "skills", skill, "SKILL.md"), skill);
  for (const agent of fixture.agents ?? []) await write(join(dir, "agents", agent), agent);
  for (const mod of fixture.mods ?? []) await write(join(dir, "mods", mod, "hooks", "hooks.json"), "{}");
  if (fixture.rules) await write(join(dir, "rules.md"), fixture.rules);
  if (fixture.hooks) await write(join(dir, "hooks", "claude.json"), JSON.stringify(fixture.hooks));
  return dir;
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "paq-"));
  paths = resolvePaths(home, join(home, "repo"));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

test("active packs link their skills and agents, inactive packs do not", async () => {
  const dev = await makePack("dev", { skills: ["commit"], agents: ["reviewer.md"] });
  await makePack("ios", { skills: ["app-icon"] });
  await writeConfig(paths, ["dev"]);

  await applyFiles(paths);

  expect(await linkTarget(join(paths.skills, "commit"))).toBe(join(dev, "skills", "commit"));
  expect(await readFile(join(paths.claudeSkills, "commit", "SKILL.md"), "utf8")).toBe("commit");
  expect(await linkTarget(join(paths.claudeAgents, "reviewer.md"))).toBe(join(dev, "agents", "reviewer.md"));
  expect(await linkTarget(join(paths.skills, "app-icon"))).toBeNull();
});

test("turning a pack off removes its links and links to deleted skills", async () => {
  const dev = await makePack("dev", { skills: ["commit", "pr"] });
  await writeConfig(paths, ["dev"]);
  await applyFiles(paths);

  await rm(join(dev, "skills", "pr"), { recursive: true });
  await applyFiles(paths);
  expect(await linkTarget(join(paths.claudeSkills, "pr"))).toBeNull();

  await writeConfig(paths, []);
  await applyFiles(paths);
  expect(await linkTarget(join(paths.skills, "commit"))).toBeNull();
  expect(await linkTarget(join(paths.claudeSkills, "commit"))).toBeNull();
});

test("two active packs cannot provide the same skill", async () => {
  await makePack("dev", { skills: ["commit"] });
  await makePack("ops", { skills: ["commit"] });
  await writeConfig(paths, ["dev", "ops"]);

  await expect(applyFiles(paths)).rejects.toThrow("provided by both dev and ops");
});

test("rules of active packs are generated for Claude and Codex, backing up what was there", async () => {
  await makePack("core", { rules: "Write standalone docs." });
  await makePack("runtime", { rules: "Use Portly." });
  await makePack("ios", { rules: "Ship builds." });
  await writeConfig(paths, ["core", "runtime"]);
  await write(paths.claudeRules, "my old rules");

  await applyFiles(paths);
  await applyFiles(paths);

  const rules = await readFile(paths.claudeRules, "utf8");
  expect(rules).toContain("Write standalone docs.\n\nUse Portly.");
  expect(rules).not.toContain("Ship builds.");
  expect(await readFile(paths.codexRules, "utf8")).toBe(rules);
  const backups = await Array.fromAsync(new Bun.Glob("*/.claude/CLAUDE.md").scan({ cwd: paths.backup, dot: true }));
  expect(backups).toHaveLength(1);
});

test("hooks of active packs are merged with their pack directory resolved", async () => {
  const design = await makePack("design", {
    hooks: { Stop: [{ hooks: [{ type: "command", command: "${PACK_DIR}/check" }] }] },
  });
  await makePack("workspace", {
    mods: ["statusline"],
    hooks: { Stop: [{ hooks: [{ type: "command", command: "afplay done.mp3" }] }] },
  });
  await writeConfig(paths, ["design", "workspace"]);

  await applyFiles(paths);

  const plugin = join(paths.build, "claude");
  const hooks = JSON.parse(await readFile(join(plugin, "paq", "hooks", "hooks.json"), "utf8"));
  expect(hooks.hooks.Stop.map((group: { hooks: { command: string }[] }) => group.hooks[0]?.command)).toEqual([
    `${design}/check`,
    "afplay done.mp3",
  ]);
  const marketplace = JSON.parse(await readFile(join(plugin, ".claude-plugin", "marketplace.json"), "utf8"));
  expect(marketplace.plugins.map((entry: { name: string }) => entry.name)).toEqual(["paq", "statusline"]);
  expect(await readFile(join(plugin, "mods", "statusline", "hooks", "hooks.json"), "utf8")).toBe("{}");
});

test("a skill installed by another tool is adopted into its pack", async () => {
  const dev = await makePack("dev", { skills: ["commit"] });
  await write(join(paths.skills, "video", "SKILL.md"), "same");
  await write(join(paths.claudeSkills, "video", "SKILL.md"), "same");
  await write(join(paths.skills, "edit", "SKILL.md"), "one");
  await write(join(paths.claudeSkills, "edit", "SKILL.md"), "two");

  const [edit, video] = await findLooseSkills(paths);
  await adoptSkill(video!, dev);

  expect(await readFile(join(dev, "skills", "video", "SKILL.md"), "utf8")).toBe("same");
  expect(await findLooseSkills(paths)).toEqual([edit!]);
  await expect(adoptSkill(edit!, dev)).rejects.toThrow("differs");
});

test("Claude hooks use commandWindows on Windows, Codex keeps both", async () => {
  const hook = { type: "command", command: "${PACK_DIR}/check", commandWindows: "${PACK_DIR}/check.cmd" };
  const dir = await makePack("design");
  await write(join(dir, "hooks", "claude.json"), JSON.stringify({ Stop: [{ hooks: [hook] }] }));
  await write(join(dir, "hooks", "codex.json"), JSON.stringify({ Stop: [{ hooks: [hook] }] }));
  const [pack] = (await listPacks(paths)).filter((candidate) => candidate.name === "design");

  const windows = await renderHooks([pack!], "claude", "win32");
  const mac = await renderHooks([pack!], "claude", "darwin");
  const codex = await renderHooks([pack!], "codex", "win32");
  expect(windows.hooks.Stop?.[0]?.hooks?.[0]).toEqual({ type: "command", command: `${dir}/check.cmd` });
  expect(mac.hooks.Stop?.[0]?.hooks?.[0]).toEqual({ type: "command", command: `${dir}/check` });
  expect(codex.hooks.Stop?.[0]?.hooks?.[0]?.commandWindows).toBe(`${dir}/check.cmd`);
});

test("a pack limited to other platforms never activates", async () => {
  const dir = await makePack("workspace", { skills: ["band"] });
  await write(join(dir, "pack.json"), JSON.stringify({ description: "mac", platforms: ["plan9"] }));
  await writeConfig(paths, ["workspace"]);

  await applyFiles(paths);

  expect(await linkTarget(join(paths.skills, "band"))).toBeNull();
  expect((await listPacks(paths))[0]?.supported).toBe(false);
});

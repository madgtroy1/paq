import { afterEach, beforeEach, expect, test } from "bun:test";
import { exists, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyFiles } from "./apply";
import { writeConfig } from "./config";
import { linkTarget } from "./links";
import { resolvePaths, type Paths } from "./paths";
import { listProjects, projectPluginName, writeProjectPacks } from "./projects";

let home: string;
let paths: Paths;
let project: string;

async function write(file: string, content: string): Promise<void> {
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, content);
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "paq-project-"));
  paths = resolvePaths(home, join(home, "repo"));
  project = join(home, "studio");
  await mkdir(project, { recursive: true });
  await write(paths.packsLock, JSON.stringify({ skills: {} }));
  await write(join(paths.packs, "video", "pack.json"), JSON.stringify({ description: "video" }));
  await write(join(paths.packs, "video", "skills", "editing", "SKILL.md"), "editing");
  await write(join(paths.packs, "video", "agents", "editor.md"), "editor");
  await write(join(paths.packs, "video", "rules.md"), "## Video studio\n\nStart with /editing.");
  await writeConfig(paths, []);
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

test("a project pack links its skills and agents and adds its rules to the project files", async () => {
  await write(join(project, "CLAUDE.md"), "# My studio\n");
  await writeProjectPacks(paths, project, ["video"]);

  await applyFiles(paths);

  const skill = join(paths.packs, "video", "skills", "editing");
  expect(await linkTarget(join(project, ".claude", "skills", "editing"))).toBe(skill);
  expect(await linkTarget(join(project, ".agents", "skills", "editing"))).toBe(skill);
  expect(await linkTarget(join(project, ".claude", "agents", "editor.md"))).toBe(join(paths.packs, "video", "agents", "editor.md"));
  const claude = await readFile(join(project, "CLAUDE.md"), "utf8");
  expect(claude.startsWith("# My studio\n\n<!-- paq:start -->")).toBe(true);
  expect(claude).toContain("Start with /editing.");
  expect(await readFile(join(project, "AGENTS.md"), "utf8")).toContain("Start with /editing.");
  expect(await linkTarget(join(paths.skills, "editing"))).toBeNull();
});

test("turning the pack off in the project removes only what paq added", async () => {
  await write(join(project, "CLAUDE.md"), "# My studio\n");
  await writeProjectPacks(paths, project, ["video"]);
  await applyFiles(paths);

  await writeProjectPacks(paths, project, []);
  await applyFiles(paths);

  expect(await readFile(join(project, "CLAUDE.md"), "utf8")).toBe("# My studio\n");
  expect(await exists(join(project, "AGENTS.md"))).toBe(false);
  expect(await exists(join(project, ".paq.json"))).toBe(false);
  expect(await exists(join(project, ".claude"))).toBe(false);
  expect(await exists(join(project, ".agents"))).toBe(false);
  expect(await listProjects(paths)).toEqual([]);
});

test("a pack on for the user is not linked again in the project, and a deleted project is dropped", async () => {
  await writeProjectPacks(paths, project, ["video"]);
  await writeConfig(paths, ["video"]);
  await applyFiles(paths);
  expect(await linkTarget(join(project, ".claude", "skills", "editing"))).toBeNull();
  expect(await linkTarget(join(paths.skills, "editing"))).toBe(join(paths.packs, "video", "skills", "editing"));

  await rm(project, { recursive: true });
  await applyFiles(paths);
  expect(await listProjects(paths)).toEqual([]);
});

test("a project pack's hooks get their own plugin and its mods join the marketplace", async () => {
  const dir = join(paths.packs, "video");
  await write(join(dir, "hooks", "claude.json"), JSON.stringify({ Stop: [{ hooks: [{ type: "command", command: "${PACK_DIR}/done" }] }] }));
  await write(join(dir, "mods", "band", "hooks", "hooks.json"), "{}");
  await writeProjectPacks(paths, project, ["video"]);

  await applyFiles(paths);

  const build = join(paths.build, "claude");
  const name = projectPluginName(project);
  const marketplace = JSON.parse(await readFile(join(build, ".claude-plugin", "marketplace.json"), "utf8"));
  expect(marketplace.plugins.map((plugin: { name: string }) => plugin.name)).toEqual(["paq", "band", name]);
  const hooks = JSON.parse(await readFile(join(build, "projects", name, "hooks", "hooks.json"), "utf8"));
  expect(hooks.hooks.Stop[0].hooks[0].command).toBe(`${dir}/done`);
  const user = JSON.parse(await readFile(join(build, "paq", "hooks", "hooks.json"), "utf8"));
  expect(user.hooks).toEqual({});
});

import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyFiles } from "./apply";
import { writeConfig } from "./config";
import { diagnose } from "./doctor";
import { resolvePaths, type Paths } from "./paths";

let home: string;
let paths: Paths;

async function write(file: string, content: string): Promise<void> {
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, content);
}

async function makeSkill(pack: string, skill: string): Promise<void> {
  const description = "Does one precise job for the user, end to end. Use when the user asks for it.";
  await write(join(paths.packs, pack, "skills", skill, "SKILL.md"), `---\nname: ${skill}\ndescription: ${description}\n---\nBody\n`);
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "paq-doctor-"));
  paths = resolvePaths(home, join(home, "repo"));
  await write(paths.packsLock, JSON.stringify({ skills: { gone: {} } }));
  await write(join(paths.packs, "dev", "pack.json"), JSON.stringify({ description: "dev", requires: { "no-such-tool-xyz": "brew install it" } }));
  await write(join(paths.packs, "ops", "pack.json"), JSON.stringify({ description: "ops" }));
  await makeSkill("dev", "commit");
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

test("a clean install has only the findings it should", async () => {
  await writeConfig(paths, ["ops"]);
  await applyFiles(paths);

  expect((await diagnose(paths)).map((finding) => finding.message)).toEqual(["gone is tracked but in no pack"]);
});

test("reports broken links, duplicates, missing requirements and hand edits", async () => {
  await makeSkill("ops", "commit");
  await writeConfig(paths, ["dev"]);
  await applyFiles(paths);
  await mkdir(paths.claudeSkills, { recursive: true });
  await symlink(join(home, "nowhere"), join(paths.claudeSkills, "lost"));
  await writeFile(paths.claudeRules, (await readFile(paths.claudeRules, "utf8")).replace("## paq", "## edited"));
  await writeFile(paths.codexRules, `my own rules\n\n${await readFile(paths.codexRules, "utf8")}`);

  const messages = (await diagnose(paths)).map((finding) => finding.message).join("\n");
  expect(messages).toContain(`broken link ${join(paths.claudeSkills, "lost")}`);
  expect(messages).toContain("skill commit is in dev and ops");
  expect(messages).toContain("dev needs no-such-tool-xyz");
  expect(messages).toContain(`${paths.claudeRules} differs from what paq generates`);
  expect(messages).not.toContain(paths.codexRules);
});

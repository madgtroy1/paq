import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { enforceManual } from "./manual";
import type { Pack } from "./packs";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "paq-manual-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function pack(skills: string[], manual: string[]): Pack {
  return { name: "design", dir, description: "", requires: {}, platforms: [], supported: true, claudePlugins: [], manual, setup: [], skills, agents: [], mods: [], active: true };
}

test("manual skills get the Claude flag and the Codex policy, once", async () => {
  const skill = join(dir, "skills", "animate");
  await mkdir(join(skill, "agents"), { recursive: true });
  await writeFile(join(skill, "SKILL.md"), "---\nname: animate\ndescription: Animate.\n---\nBody\n");
  await writeFile(join(skill, "agents", "openai.yaml"), 'interface:\n  display_name: "Animate"\n');

  await enforceManual([pack(["animate", "other"], ["animate"])]);
  await enforceManual([pack(["animate", "other"], ["animate"])]);

  expect(await readFile(join(skill, "SKILL.md"), "utf8")).toBe(
    "---\nname: animate\ndisable-model-invocation: true\ndescription: Animate.\n---\nBody\n",
  );
  expect(await readFile(join(skill, "agents", "openai.yaml"), "utf8")).toBe(
    'interface:\n  display_name: "Animate"\n\npolicy:\n  allow_implicit_invocation: false\n',
  );
});

test("a skill flagged user-only in SKILL.md gets the Codex policy too", async () => {
  const skill = join(dir, "skills", "plan");
  await mkdir(skill, { recursive: true });
  await writeFile(join(skill, "SKILL.md"), "---\nname: plan\ndisable-model-invocation: true\n---\n");

  await enforceManual([pack(["plan"], [])]);

  expect(await readFile(join(skill, "agents", "openai.yaml"), "utf8")).toBe("policy:\n  allow_implicit_invocation: false\n");
});

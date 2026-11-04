import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Paths } from "./paths";

export type LooseSkill = {
  name: string;
  copies: string[];
};

async function realSkillDirectories(directory: string): Promise<{ name: string; path: string }[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const found = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && (await Bun.file(join(path, "SKILL.md")).exists())) {
      found.push({ name: entry.name, path });
    }
  }
  return found;
}

export async function findLooseSkills(paths: Paths, extraDirectories: string[] = []): Promise<LooseSkill[]> {
  const byName = new Map<string, string[]>();
  for (const directory of [paths.skills, paths.claudeSkills, ...extraDirectories]) {
    for (const { name, path } of await realSkillDirectories(directory)) {
      byName.set(name, [...(byName.get(name) ?? []), path]);
    }
  }
  return [...byName]
    .map(([name, copies]) => ({ name, copies }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function sameSkill(a: string, b: string): Promise<boolean> {
  const [left, right] = await Promise.all([
    Bun.file(join(a, "SKILL.md")).text(),
    Bun.file(join(b, "SKILL.md")).text(),
  ]);
  return left === right;
}

export async function adoptSkill(skill: LooseSkill, packDir: string): Promise<void> {
  const [primary, ...duplicates] = skill.copies;
  if (!primary) return;
  for (const duplicate of duplicates) {
    if (!(await sameSkill(primary, duplicate))) {
      throw new Error(`${skill.name} differs between ${primary} and ${duplicate}. Keep one, then run again.`);
    }
  }

  const destination = join(packDir, "skills", skill.name);
  await mkdir(join(packDir, "skills"), { recursive: true });
  await rm(destination, { recursive: true, force: true });
  await rename(primary, destination);
  for (const duplicate of duplicates) await rm(duplicate, { recursive: true });
}

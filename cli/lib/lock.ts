import { copyFile, exists, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { Paths } from "./paths";

type Lock = {
  skills: Record<string, unknown>;
  [key: string]: unknown;
};

export async function pullLock(paths: Paths): Promise<void> {
  if (!(await exists(paths.packsLock))) return;
  await mkdir(dirname(paths.lock), { recursive: true });
  await copyFile(paths.packsLock, paths.lock);
}

export async function pushLock(paths: Paths): Promise<void> {
  if (await exists(paths.lock)) await copyFile(paths.lock, paths.packsLock);
}

export async function untrackSkills(paths: Paths, names: string[], { strict = true } = {}): Promise<void> {
  const lock = (await Bun.file(paths.packsLock).json()) as Lock;
  for (const name of names) {
    if (strict && !(name in lock.skills)) throw new Error(`${name} is not tracked upstream`);
    delete lock.skills[name];
  }
  await Bun.write(paths.packsLock, `${JSON.stringify(lock, null, 2)}\n`);
  await pullLock(paths);
}

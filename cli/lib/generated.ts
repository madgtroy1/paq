import { lstat, mkdir, rename } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { writeBlock } from "./block";
import type { Paths } from "./paths";

const runStamp = new Date().toISOString().replace(/[:.]/g, "-");

async function readGenerated(paths: Paths): Promise<string[]> {
  const file = Bun.file(paths.generated);
  return (await file.exists()) ? ((await file.json()) as string[]) : [];
}

async function backup(paths: Paths, file: string): Promise<void> {
  const destination = join(paths.backup, runStamp, relative(paths.home, file));
  await mkdir(dirname(destination), { recursive: true });
  await rename(file, destination);
}

export async function writeGenerated(paths: Paths, file: string, content: string): Promise<void> {
  const generated = await readGenerated(paths);
  const existing = await lstat(file).catch(() => null);
  if (existing && !generated.includes(file)) await backup(paths, file);

  await mkdir(dirname(file), { recursive: true });
  await Bun.write(file, content);
  if (!generated.includes(file)) {
    await Bun.write(paths.generated, `${JSON.stringify([...generated, file].sort(), null, 2)}\n`);
  }
}

export async function writeRules(paths: Paths, file: string, rules: string): Promise<void> {
  const generated = await readGenerated(paths);
  await writeBlock(file, rules, generated.includes(file));
  if (generated.includes(file)) {
    await Bun.write(paths.generated, `${JSON.stringify(generated.filter((entry) => entry !== file), null, 2)}\n`);
  }
}

import { lstat, mkdir, readlink, rm, stat, symlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const windows = process.platform === "win32";

async function lstatOrNull(path: string) {
  return lstat(path).catch(() => null);
}

// Windows reports junction targets as absolute paths, sometimes prefixed with \\?\ or ending in a separator.
function normalize(path: string): string {
  return resolve(path.replace(/^\\\\\?\\/, "")).replace(/(?<=.)[\\/]+$/, "");
}

export async function linkTarget(path: string): Promise<string | null> {
  const stats = await lstatOrNull(path);
  if (!stats?.isSymbolicLink()) return null;
  return normalize(resolve(dirname(path), await readlink(path)));
}

// Junctions link folders on Windows without admin rights; file links need Developer Mode there.
async function createLink(path: string, target: string): Promise<void> {
  if (!windows) return symlink(target, path);
  if ((await stat(target)).isDirectory()) return symlink(target, path, "junction");
  try {
    await symlink(target, path, "file");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
    throw new Error(`Linking ${path} needs Developer Mode: Settings > System > For developers.`);
  }
}

export async function ensureLink(path: string, target: string): Promise<void> {
  const stats = await lstatOrNull(path);
  if (stats && !stats.isSymbolicLink()) {
    throw new Error(`${path} exists and is not a link. Run \`paq skill adopt\` or move it away.`);
  }
  if (stats && (await linkTarget(path)) === normalize(target)) return;
  if (stats) await rm(path);
  await mkdir(dirname(path), { recursive: true });
  await createLink(path, target);
}

export async function removeLink(path: string, expectedTarget: string): Promise<void> {
  if ((await linkTarget(path)) === normalize(expectedTarget)) await rm(path);
}

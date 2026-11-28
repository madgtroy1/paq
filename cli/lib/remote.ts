import { cp, exists, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, resolve } from "node:path";
import type { Paths } from "./paths";
import { tryCapture } from "./run";

export type PackSource = { url: string; path: string | null; ref: string | null };
export type LockedPack = { source: string; path: string; commit: string };
type PackLock = { packs: Record<string, LockedPack> };
type Fetched = { dir: string; path: string; commit: string };

export function parseSource(source: string): PackSource {
  if (source.startsWith(".") || isAbsolute(source)) return { url: resolve(source), path: null, ref: null };
  if (source.includes("://") || source.startsWith("git@")) return { url: source, path: null, ref: null };

  const [location = "", ref] = source.replace(/^github:/, "").split("@");
  const [owner, repo, ...rest] = location.split("/");
  if (!owner || !repo) throw new Error(`Cannot read ${source}: use owner/repo[/pack][@ref], a git URL or a folder.`);
  return { url: `https://github.com/${owner}/${repo}.git`, path: rest.join("/") || null, ref: ref ?? null };
}

async function packsIn(folder: string): Promise<string[]> {
  const scan = (pattern: string) => Array.fromAsync(new Bun.Glob(pattern).scan({ cwd: folder }));
  const files = [...(await scan("pack.json")), ...(await scan("packs/*/pack.json"))];
  return files.map((file) => file.replaceAll("\\", "/").replace(/\/?pack\.json$/, "")).sort();
}

async function locate(folder: string, wanted: string | null): Promise<string> {
  if (wanted && (await exists(join(folder, wanted, "pack.json")))) return wanted;
  const found = await packsIn(folder);
  const match = wanted ? found.find((path) => path === wanted || path === `packs/${wanted}`) : found.length === 1 ? found[0] : undefined;
  if (match !== undefined) return match;
  const names = found.map((path) => basename(path) || "(root)").join(", ") || "none";
  throw new Error(wanted ? `No pack ${wanted} there. Packs found: ${names}.` : `Several packs there, name one: ${names}.`);
}

export async function fetchPack<T>(source: PackSource, use: (fetched: Fetched) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "paq-pack-"));
  try {
    const branch = source.ref ? ["--branch", source.ref] : [];
    const clone = await tryCapture(["git", "clone", "--depth", "1", "--quiet", ...branch, source.url, folder]);
    if (!clone.ok) throw new Error(`Could not fetch ${source.url}: ${clone.output.trim()}`);
    const path = await locate(folder, source.path);
    const commit = (await tryCapture(["git", "-C", folder, "rev-parse", "HEAD"])).output.trim();
    return await use({ dir: join(folder, path), path, commit });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export async function installPack(from: string, destination: string): Promise<void> {
  await rm(destination, { recursive: true, force: true });
  await cp(from, destination, { recursive: true, filter: (file) => basename(file) !== ".git" });
}

export async function readPackLock(paths: Paths): Promise<PackLock> {
  const file = Bun.file(paths.packLock);
  return (await file.exists()) ? ((await file.json()) as PackLock) : { packs: {} };
}

export async function writePackLock(paths: Paths, lock: PackLock): Promise<void> {
  const names = Object.keys(lock.packs).sort();
  if (names.length === 0) {
    if (await exists(paths.packLock)) await rm(paths.packLock);
    return;
  }
  const packs = Object.fromEntries(names.map((name) => [name, lock.packs[name]]));
  await Bun.write(paths.packLock, `${JSON.stringify({ packs }, null, 2)}\n`);
}

export async function addPack(paths: Paths, source: string, options: { pack?: string; as?: string } = {}): Promise<{ name: string; commit: string }> {
  const parsed = parseSource(source);
  const wanted = { ...parsed, path: options.pack ?? parsed.path };
  return fetchPack(wanted, async ({ dir, path, commit }) => {
    const name = options.as ?? (basename(path) || basename(wanted.url, ".git"));
    const destination = join(paths.packs, name);
    if (await exists(destination)) throw new Error(`A pack named ${name} already exists; pick another name with --as.`);
    await installPack(dir, destination);
    const lock = await readPackLock(paths);
    lock.packs[name] = { source, path, commit };
    await writePackLock(paths, lock);
    return { name, commit };
  });
}

export async function updatePacks(paths: Paths): Promise<string[]> {
  const lock = await readPackLock(paths);
  const updated: string[] = [];
  for (const [name, entry] of Object.entries(lock.packs)) {
    const parsed = parseSource(entry.source);
    await fetchPack({ ...parsed, path: entry.path }, async ({ dir, commit }) => {
      if (commit === entry.commit) return;
      await installPack(dir, join(paths.packs, name));
      lock.packs[name] = { ...entry, commit };
      updated.push(name);
    });
  }
  await writePackLock(paths, lock);
  return updated;
}

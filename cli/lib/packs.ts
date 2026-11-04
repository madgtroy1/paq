import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { readConfig } from "./config";
import type { Paths } from "./paths";

export type ClaudePlugin = {
  marketplace: string;
  id: string;
};

export type Pack = {
  name: string;
  dir: string;
  description: string;
  requires: Record<string, string | null>;
  platforms: string[];
  supported: boolean;
  claudePlugins: ClaudePlugin[];
  manual: string[];
  setup: string[];
  skills: string[];
  agents: string[];
  mods: string[];
  active: boolean;
};

type Manifest = {
  description: string;
  requires?: Record<string, string | Record<string, string>>;
  platforms?: string[];
  plugins?: { claude?: ClaudePlugin[] };
  manual?: string[];
  setup?: string[];
};

function installCommands(requires: Manifest["requires"] = {}): Record<string, string | null> {
  return Object.fromEntries(
    Object.entries(requires).map(([command, install]) => [
      command,
      typeof install === "string" ? install : (install[process.platform] ?? null),
    ]),
  );
}

async function entries(path: string, keep: (name: string, isDirectory: boolean) => boolean) {
  const found = await readdir(path, { withFileTypes: true }).catch(() => []);
  return found
    .filter((entry) => !entry.name.startsWith(".") && keep(entry.name, entry.isDirectory()))
    .map((entry) => entry.name)
    .sort();
}

export function subdirectories(path: string): Promise<string[]> {
  return entries(path, (_, isDirectory) => isDirectory);
}

export async function listPacks(paths: Paths): Promise<Pack[]> {
  const active = (await readConfig(paths))?.activePacks ?? [];
  const names = await subdirectories(paths.packs);
  return Promise.all(
    names.map(async (name) => {
      const dir = join(paths.packs, name);
      const manifest = (await Bun.file(join(dir, "pack.json")).json()) as Manifest;
      const platforms = manifest.platforms ?? [];
      const supported = platforms.length === 0 || platforms.includes(process.platform);
      return {
        name,
        dir,
        description: manifest.description,
        requires: installCommands(manifest.requires),
        platforms,
        supported,
        claudePlugins: manifest.plugins?.claude ?? [],
        manual: manifest.manual ?? [],
        setup: manifest.setup ?? [],
        skills: await subdirectories(join(dir, "skills")),
        agents: await entries(join(dir, "agents"), (file) => file.endsWith(".md")),
        mods: await subdirectories(join(dir, "mods")),
        active: supported && active.includes(name),
      };
    }),
  );
}

export async function createPack(paths: Paths, name: string, description: string): Promise<string> {
  const dir = join(paths.packs, name);
  await Bun.write(join(dir, "pack.json"), `${JSON.stringify({ description }, null, 2)}\n`);
  return dir;
}

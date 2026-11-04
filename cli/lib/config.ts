import type { Paths } from "./paths";

export type Config = {
  packs: string;
  activePacks: string[];
};

export async function readConfig(paths: Paths): Promise<Config | null> {
  const file = Bun.file(paths.config);
  return (await file.exists()) ? ((await file.json()) as Config) : null;
}

export async function writeConfig(paths: Paths, activePacks: Iterable<string>): Promise<void> {
  const config: Config = { packs: paths.root, activePacks: [...new Set(activePacks)].sort() };
  await Bun.write(paths.config, `${JSON.stringify(config, null, 2)}\n`);
}

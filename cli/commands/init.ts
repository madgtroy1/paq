import { exists, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { type Command } from "../lib/cli";
import { readConfig, writeConfig } from "../lib/config";
import { resolvePaths } from "../lib/paths";
import { run } from "../lib/run";
import { dim, green } from "../lib/style";

async function initPacks([folder = "."]: string[]): Promise<void> {
  const root = resolve(folder);
  const paths = resolvePaths(homedir(), root);
  const created = !(await exists(paths.packs));

  if (created) {
    await mkdir(paths.packs, { recursive: true });
    await Bun.write(join(paths.packs, "core", "pack.json"), `${JSON.stringify({ description: "Rules and skills for every session" }, null, 2)}\n`);
    await Bun.write(paths.packsLock, `${JSON.stringify({ version: 3, skills: {} }, null, 2)}\n`);
    if (!(await exists(join(root, ".git")))) await run(["git", "init", "-q", root], { quiet: true });
  }

  const previous = await readConfig(paths);
  await writeConfig(paths, previous?.activePacks ?? []);
  console.log(`${green("✓")} ${created ? "Created" : "Registered"} the packs folder ${root}`);
  console.log(dim("Next: `paq install` to link it, then `paq on <pack>`."));
}

export const init: Command = {
  name: "init",
  args: "[folder]",
  summary: "Create a packs folder, or register an existing one (default: the current folder).",
  run: initPacks,
};

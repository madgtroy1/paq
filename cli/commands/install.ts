import * as prompt from "@clack/prompts";
import { mkdir } from "node:fs/promises";
import { apply } from "../lib/apply";
import type { Command } from "../lib/cli";
import { readConfig, writeConfig } from "../lib/config";
import { pullLock } from "../lib/lock";
import { listPacks } from "../lib/packs";
import { loadPaths } from "../lib/paths";
import { projectRoot, readProjectPacks, writeProjectPacks } from "../lib/projects";
import { installRequirements, runSetup } from "../lib/requirements";
import { option } from "../lib/run";
import { adopt } from "./adopt";
import { choose, platformNote } from "./pack";

async function installPaq(args: string[]): Promise<void> {
  const paths = await loadPaths();
  prompt.intro("paq install");
  await mkdir(paths.agents, { recursive: true });
  await pullLock(paths);
  await adopt([]);

  const packs = option(args, "--packs")?.split(",");
  if (packs) {
    await writeConfig(paths, packs);
  } else if (!(await readConfig(paths))) {
    const selected = await choose(await listPacks(paths), new Set(["core"]));
    if (!selected) return;
    await writeConfig(paths, selected);
  }

  const root = await projectRoot();
  const projectPacks = await readProjectPacks(root);
  if (projectPacks.length > 0) await writeProjectPacks(paths, root, projectPacks);

  const all = await listPacks(paths);
  for (const pack of all.filter((candidate) => packs?.includes(candidate.name) && !candidate.supported)) {
    prompt.log.warn(`${pack.name} runs on ${platformNote(pack)}; it stays off here.`);
  }
  const active = all.filter((pack) => pack.active);
  const needed = all.filter((pack) => pack.active || (pack.supported && projectPacks.includes(pack.name)));
  await installRequirements(needed);
  await runSetup(needed);
  await apply(paths);
  prompt.outro(`Active packs: ${active.map((pack) => pack.name).join(", ") || "none"}. Start a new session to use them.`);
}

export const install: Command = {
  name: "install",
  args: "[--packs <pack,pack>]",
  summary: "Link this repo into ~/.agents, ~/.claude and ~/.codex, adopt existing skills and turn packs on.",
  run: installPaq,
};

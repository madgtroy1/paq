import { apply } from "../lib/apply";
import type { Command } from "../lib/cli";
import { pullLock, pushLock } from "../lib/lock";
import { listPacks } from "../lib/packs";
import { loadPaths } from "../lib/paths";
import { updatePacks } from "../lib/remote";
import { runSetup } from "../lib/requirements";
import { run, tryCapture } from "../lib/run";
import { dim, green, plural, yellow } from "../lib/style";
import { adopt } from "./adopt";

const update = ["npx", "-y", "skills@latest", "update", "-g", "-y"];

async function changedSkills(repo: string): Promise<string[]> {
  const { output } = await tryCapture(["git", "status", "--porcelain", "--", "packs"], repo);
  const skills = output
    .split("\n")
    .map((line) => /packs\/([^/]+)\/skills\/([^/]+)/.exec(line))
    .filter((match) => match !== null)
    .map(([, pack, skill]) => `${pack}/${skill}`);
  return [...new Set(skills)].sort();
}

async function syncSkills(args: string[]): Promise<void> {
  const paths = await loadPaths();
  const verbose = args.includes("--verbose");
  await pullLock(paths);
  console.log(dim("Checking upstream sources…"));
  const packs = await updatePacks(paths);
  const ok = verbose ? await run(update) : (await tryCapture(update)).ok;
  await pushLock(paths);
  await adopt([]);
  await apply(paths);
  await runSetup((await listPacks(paths)).filter((pack) => pack.active));

  const changed = await changedSkills(paths.root);
  if (!ok) console.log(`${yellow("!")} Some sources could not update. Run \`paq sync --verbose\` to see why.`);
  if (packs.length > 0) console.log(`${green("✓")} ${plural(packs.length, "pack")} updated: ${packs.join(", ")}`);
  if (changed.length === 0 && packs.length === 0) return console.log(`${green("✓")} Every tracked pack and skill matches its upstream.`);
  if (changed.length === 0) return console.log(dim(`Review with \`git -C ${paths.root} diff packs\`, then commit or \`git restore\` what you reject.`));
  console.log(`${green("✓")} ${plural(changed.length, "skill")} changed: ${changed.join(", ")}`);
  console.log(dim(`Review with \`git -C ${paths.root} diff packs\`, then commit or \`git restore\` what you reject.`));
}

export const sync: Command = {
  name: "sync",
  args: "[--verbose]",
  summary: "Pull upstream updates of tracked packs and skills, and list what changed to review.",
  run: syncSkills,
};

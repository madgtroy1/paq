import { UsageError } from "../lib/cli";
import { pullLock, pushLock } from "../lib/lock";
import { loadPaths } from "../lib/paths";
import { option, run } from "../lib/run";
import { adopt } from "./adopt";

export async function add(args: string[]): Promise<void> {
  const [source, ...rest] = args;
  if (!source || source.startsWith("--")) throw new UsageError("Give a GitHub repo or URL.");

  const paths = await loadPaths();
  const skill = option(rest, "--skill");
  const pack = option(rest, "--pack");
  const selection = skill ? ["-s", skill, "-y"] : [];

  await pullLock(paths);
  if (!(await run(["npx", "-y", "skills@latest", "add", source, "-g", "-a", "codex", ...selection]))) {
    throw new Error(`Could not add ${source}`);
  }
  await pushLock(paths);
  await adopt(pack ? ["--pack", pack] : []);
}

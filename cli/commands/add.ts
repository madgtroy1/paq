import { UsageError } from "../lib/cli";
import { pullLock, pushLock } from "../lib/lock";
import { loadPaths } from "../lib/paths";
import { option, run, tryCapture } from "../lib/run";
import { dim } from "../lib/style";
import { adopt } from "./adopt";

export async function add(args: string[]): Promise<void> {
  const [source, ...rest] = args;
  if (!source || source.startsWith("--")) throw new UsageError("Give a GitHub repo or URL.");

  const paths = await loadPaths();
  const skill = option(rest, "--skill");
  const pack = option(rest, "--pack");
  const selection = skill ? ["-s", skill, "-y"] : [];

  const install = ["npx", "-y", "skills@latest", "add", source, "-g", "-a", "codex", ...selection];

  await pullLock(paths);
  if (!skill || rest.includes("--verbose")) {
    if (!(await run(install))) throw new Error(`Could not add ${source}`);
  } else {
    console.log(dim(`Fetching ${source}…`));
    const result = await tryCapture(install);
    if (!result.ok) throw new Error(`Could not add ${source}\n${result.output.trim()}`);
  }
  await pushLock(paths);
  await adopt(pack ? ["--pack", pack] : []);
}

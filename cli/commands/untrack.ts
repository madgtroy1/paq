import { UsageError } from "../lib/cli";
import { untrackSkills } from "../lib/lock";
import { loadPaths } from "../lib/paths";

export async function untrack(names: string[]): Promise<void> {
  if (names.length === 0) throw new UsageError("Name at least one skill.");
  await untrackSkills(await loadPaths(), names);
  console.log(`No longer synced upstream: ${names.join(", ")}`);
}

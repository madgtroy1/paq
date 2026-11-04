import { rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import type { Pack } from "./packs";
import type { Paths } from "./paths";
import { type Project, projectPacks, projectPluginName } from "./projects";
import { capture, run } from "./run";

const paq = "paq";

type Installed = { id: string; scope: string; projectPath?: string };
type Wanted = { id: string; root: string | null };

async function claude(args: string[], cwd?: string): Promise<void> {
  if (!(await run(["claude", "plugin", ...args], { cwd, quiet: true }))) {
    throw new Error(`claude plugin ${args.join(" ")} failed`);
  }
}

async function list<T>(args: string[]): Promise<T[]> {
  return JSON.parse(await capture(["claude", "plugin", ...args, "--json"])) as T[];
}

function marketplaceOf(id: string): string {
  return id.slice(id.indexOf("@") + 1);
}

function pluginsOf(packs: Pack[], root: string | null, hookPlugin: string | null): Wanted[] {
  const names = [...(hookPlugin ? [hookPlugin] : []), ...packs.flatMap((pack) => pack.mods)];
  return [
    ...names.map((name) => ({ id: `${name}@${paq}`, root })),
    ...packs.flatMap((pack) => pack.claudePlugins.map((plugin) => ({ id: plugin.id, root }))),
  ];
}

// Uninstalling the last project plugin leaves `{"enabledPlugins": {}}` behind; drop it when nothing else is there.
async function tidyProjectSettings(root: string): Promise<void> {
  const file = join(root, ".claude", "settings.json");
  const settings = await Bun.file(file).json().catch(() => null);
  if (!settings || JSON.stringify(settings) !== '{"enabledPlugins":{}}') return;
  await rm(file);
  await rmdir(join(root, ".claude")).catch(() => undefined);
}

export async function syncClaudePlugins(paths: Paths, packs: Pack[], projects: Project[]): Promise<void> {
  if (!Bun.which("claude")) return;
  const active = packs.filter((pack) => pack.active);
  const hooked = async (pack: Pack) => Bun.file(join(pack.dir, "hooks", "claude.json")).exists();

  const wanted = pluginsOf(active, null, paq);
  for (const project of projects) {
    const scoped = projectPacks(packs, project);
    const hasHooks = (await Promise.all(scoped.map(hooked))).some(Boolean);
    wanted.push(...pluginsOf(scoped, project.root, hasHooks ? projectPluginName(project.root) : null));
  }

  const marketplaces = (await list<{ name: string }>(["marketplace", "list"])).map((entry) => entry.name);
  if (marketplaces.includes(paq)) await claude(["marketplace", "update", paq]);
  else await claude(["marketplace", "add", join(paths.build, "claude")]);
  for (const plugin of packs.flatMap((pack) => pack.claudePlugins)) {
    const needed = wanted.some((entry) => entry.id === plugin.id);
    if (needed && !marketplaces.includes(marketplaceOf(plugin.id))) await claude(["marketplace", "add", plugin.marketplace]);
  }

  const thirdParty = new Set(packs.flatMap((pack) => pack.claudePlugins.map((plugin) => plugin.id)));
  const installed = (await list<Installed>(["list"]))
    .filter((plugin) => marketplaceOf(plugin.id) === paq || thirdParty.has(plugin.id))
    .filter((plugin) => plugin.scope === "user" || (plugin.scope === "project" && plugin.projectPath))
    .map((plugin) => ({ id: plugin.id, root: plugin.scope === "user" ? null : (plugin.projectPath ?? null) }));

  const same = (a: Wanted, b: Wanted) => a.id === b.id && a.root === b.root;
  for (const entry of wanted.filter((candidate) => !installed.some((item) => same(item, candidate)))) {
    await claude(["install", entry.id, ...(entry.root ? ["--scope", "project"] : [])], entry.root ?? undefined);
  }
  for (const entry of installed.filter((candidate) => !wanted.some((item) => same(item, candidate)))) {
    await claude(["uninstall", entry.id, ...(entry.root ? ["--scope", "project"] : [])], entry.root ?? undefined);
    if (entry.root) await tidyProjectSettings(entry.root);
  }
}

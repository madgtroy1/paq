import { cp, exists, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { syncClaudePlugins } from "./claude";
import { writeGenerated, writeRules } from "./generated";
import { ensureLink, linkTarget, removeLink } from "./links";
import { enforceManual } from "./manual";
import { listPacks, type Pack } from "./packs";
import type { Paths } from "./paths";
import { applyProjects, listProjects, type Project, projectPacks, projectPluginName } from "./projects";
import { renderHooks, renderRules } from "./render";

type Link = { path: string; target: string };

function packLinks(paths: Paths, pack: Pack): Link[] {
  return [
    ...pack.skills.flatMap((skill) => {
      const agentLink = join(paths.skills, skill);
      return [
        { path: agentLink, target: join(pack.dir, "skills", skill) },
        { path: join(paths.claudeSkills, skill), target: agentLink },
      ];
    }),
    ...pack.agents.map((agent) => ({
      path: join(paths.claudeAgents, agent),
      target: join(pack.dir, "agents", agent),
    })),
  ];
}

function engineLinks(paths: Paths): Link[] {
  const agentLink = join(paths.skills, "paq");
  return [
    { path: agentLink, target: paths.engineSkill },
    { path: join(paths.claudeSkills, "paq"), target: agentLink },
  ];
}

async function syncLinks(paths: Paths, packs: Pack[]): Promise<void> {
  const owners = new Map<string, string>(engineLinks(paths).map((link) => [link.path, "paq"]));
  for (const link of engineLinks(paths)) await ensureLink(link.path, link.target);
  for (const pack of packs.filter((candidate) => candidate.active)) {
    for (const link of packLinks(paths, pack)) {
      const owner = owners.get(link.path);
      if (owner) throw new Error(`${link.path} is provided by both ${owner} and ${pack.name}`);
      owners.set(link.path, pack.name);
    }
  }

  for (const pack of packs) {
    for (const link of packLinks(paths, pack)) {
      if (pack.active) await ensureLink(link.path, link.target);
      else if (!owners.has(link.path)) await removeLink(link.path, link.target);
    }
  }

  for (const directory of [paths.skills, paths.claudeSkills, paths.claudeAgents]) {
    for (const name of await readdir(directory).catch(() => [])) {
      const path = join(directory, name);
      const target = await linkTarget(path);
      const isOurs = target?.startsWith(paths.packs) || target?.startsWith(paths.skills);
      if (target && isOurs && !(await exists(target))) await rm(path);
    }
  }
}

async function writeHookPlugin(dir: string, name: string, description: string, packs: Pack[]): Promise<void> {
  await Bun.write(join(dir, ".claude-plugin", "plugin.json"), `${JSON.stringify({ name, description }, null, 2)}\n`);
  await Bun.write(join(dir, "hooks", "hooks.json"), `${JSON.stringify(await renderHooks(packs, "claude"), null, 2)}\n`);
}

async function buildClaudeMarketplace(paths: Paths, packs: Pack[], projects: Project[]): Promise<void> {
  const root = join(paths.build, "claude");
  const active = packs.filter((pack) => pack.active);
  const withHooks = async (pack: Pack) => Bun.file(join(pack.dir, "hooks", "claude.json")).exists();
  const projectPlugins = [];
  for (const project of projects) {
    const scoped = projectPacks(packs, project);
    const hooked = [];
    for (const pack of scoped) if (await withHooks(pack)) hooked.push(pack);
    if (hooked.length > 0) projectPlugins.push({ name: projectPluginName(project.root), root: project.root, packs: hooked });
  }
  const modPacks = [...active, ...projects.flatMap((project) => projectPacks(packs, project))];
  const mods = [...new Map(modPacks.flatMap((pack) => pack.mods.map((mod) => [mod, join(pack.dir, "mods", mod)] as const)))];

  const marketplace = {
    name: "paq",
    owner: { name: "paq" },
    plugins: [
      { name: "paq", source: "./paq" },
      ...mods.map(([mod]) => ({ name: mod, source: `./mods/${mod}` })),
      ...projectPlugins.map((plugin) => ({ name: plugin.name, source: `./projects/${plugin.name}` })),
    ],
  };
  await Bun.write(join(root, ".claude-plugin", "marketplace.json"), `${JSON.stringify(marketplace, null, 2)}\n`);
  await writeHookPlugin(join(root, "paq"), "paq", "Hooks of the packs on for the user", active);

  // Claude refuses plugin files that resolve outside the marketplace directory, so mods are copied, not linked.
  await rm(join(root, "mods"), { recursive: true, force: true });
  for (const [mod, dir] of mods) await cp(dir, join(root, "mods", mod), { recursive: true });

  await rm(join(root, "projects"), { recursive: true, force: true });
  for (const plugin of projectPlugins) {
    await writeHookPlugin(join(root, "projects", plugin.name), plugin.name, `Hooks of the packs on in ${plugin.root}`, plugin.packs);
  }
}

export async function applyFiles(paths: Paths): Promise<Pack[]> {
  const packs = await listPacks(paths);
  const active = packs.filter((pack) => pack.active);

  await enforceManual(packs);
  await syncLinks(paths, packs);
  const rules = await renderRules(active);
  await writeRules(paths, paths.claudeRules, rules);
  await writeRules(paths, paths.codexRules, rules);
  await writeGenerated(paths, paths.codexHooks, `${JSON.stringify(await renderHooks(active, "codex"), null, 2)}\n`);
  await applyProjects(paths, packs);
  await buildClaudeMarketplace(paths, packs, await listProjects(paths));
  return packs;
}

export async function apply(paths: Paths): Promise<void> {
  const packs = await applyFiles(paths);
  await syncClaudePlugins(paths, packs, await listProjects(paths));
}

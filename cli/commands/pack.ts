import * as prompt from "@clack/prompts";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { apply } from "../lib/apply";
import { type Command, table, UsageError } from "../lib/cli";
import { writeConfig } from "../lib/config";
import { untrackSkills } from "../lib/lock";
import { isUserOnly } from "../lib/manual";
import { createPack, listPacks, type Pack } from "../lib/packs";
import { loadPaths, type Paths } from "../lib/paths";
import { listProjects, projectRoot, readProjectPacks, writeProjectPacks } from "../lib/projects";
import { addPack, readPackLock, writePackLock } from "../lib/remote";
import { installRequirements, runSetup } from "../lib/requirements";
import { option } from "../lib/run";
import { bold, cyan, dim, green, plural, red } from "../lib/style";

type Scope = "user" | "project";

async function load() {
  const paths = await loadPaths();
  const packs = await listPacks(paths);
  const active = new Set(packs.filter((pack) => pack.active).map((pack) => pack.name));
  const root = await projectRoot();
  const project = new Set(await readProjectPacks(root));
  return { paths, packs, active, root, project };
}

function parseScope(args: string[]): { scope: Scope; names: string[] } {
  const index = args.indexOf("--scope");
  if (index === -1) return { scope: "user", names: args };
  const scope = args[index + 1];
  if (scope !== "user" && scope !== "project") throw new UsageError("--scope takes user or project.");
  return { scope, names: args.filter((_, position) => position !== index && position !== index + 1) };
}

async function hasHooks(pack: Pack): Promise<boolean> {
  const files = await Promise.all(["claude", "codex"].map((agent) => Bun.file(join(pack.dir, "hooks", `${agent}.json`)).exists()));
  return files.some(Boolean);
}

function projectReady(packs: Pack[], active: Set<string>): Pack[] {
  const shared = packs.find((pack) => active.has(pack.name));
  if (shared) throw new Error(`${shared.name} is already on for the user, so every project has it.`);
  return packs;
}

function known(packs: Pack[], names: string[]): Pack[] {
  if (names.length === 0) throw new UsageError("Name at least one pack.");
  return names.map((name) => {
    const pack = packs.find((candidate) => candidate.name === name);
    if (!pack) throw new Error(`Unknown pack: ${name}. Run \`paq list\`.`);
    return pack;
  });
}

const platformNames: Record<string, string> = { darwin: "macOS", win32: "Windows", linux: "Linux" };

export function platformNote(pack: Pack): string {
  return `${pack.platforms.map((platform) => platformNames[platform] ?? platform).join(", ")} only`;
}

function supported(packs: Pack[]): Pack[] {
  const unsupported = packs.find((pack) => !pack.supported);
  if (unsupported) throw new Error(`${unsupported.name} runs on ${platformNote(unsupported)}.`);
  return packs;
}

async function activate(selected: Set<string>, scope: Scope = "user"): Promise<void> {
  const { paths, packs, active, root, project } = await load();
  const current = scope === "user" ? active : project;
  const enabled = packs.filter((pack) => selected.has(pack.name) && !current.has(pack.name));
  const disabled = packs.filter((pack) => current.has(pack.name) && !selected.has(pack.name));
  await installRequirements(enabled);
  await runSetup(enabled);
  if (scope === "user") await writeConfig(paths, selected);
  else await writeProjectPacks(paths, root, selected);
  await apply(paths);

  if (enabled.length + disabled.length === 0) return console.log(dim("No changes."));
  const where = scope === "user" ? "" : ` in ${root}`;
  for (const pack of enabled) console.log(`${green("✓")} ${bold(pack.name)} on${where}: ${await contents(pack)}`);
  for (const pack of disabled) console.log(`${dim("○")} ${bold(pack.name)} off${where}`);
  console.log(dim("Applies from the next agent session."));
}

async function contents(pack: Pack): Promise<string> {
  const hooks = await hasHooks(pack);
  const parts = [
    [pack.skills.length, "skill"],
    [pack.agents.length, "agent"],
    [(await Bun.file(join(pack.dir, "rules.md")).exists()) ? 1 : 0, "rules"],
    [hooks ? 1 : 0, "hooks"],
    [pack.mods.length, "mod"],
    [pack.claudePlugins.length, "plugin"],
  ] as const;
  const listed = parts.filter(([count]) => count > 0).map(([count, label]) =>
    label === "rules" || label === "hooks" ? label : `${count} ${label}${count > 1 ? "s" : ""}`,
  );
  return listed.join(", ") || "nothing yet";
}

export async function choose(packs: Pack[], current: Set<string>): Promise<Set<string> | null> {
  if (!process.stdin.isTTY) throw new UsageError("Choosing packs needs a terminal; use `paq on`.");
  const selected = await prompt.multiselect({
    message: "Active packs",
    options: packs.filter((pack) => pack.supported).map((pack) => ({ value: pack.name, label: pack.name, hint: pack.description })),
    initialValues: [...current],
    required: false,
  });
  if (prompt.isCancel(selected)) return null;
  return new Set(selected);
}

function state(pack: Pack, project: Set<string>): string {
  if (pack.active) return green("on");
  return project.has(pack.name) ? cyan("project") : dim("off");
}

function printList(packs: Pack[], project: Set<string>): void {
  const rank = (pack: Pack) => (pack.active ? 2 : project.has(pack.name) ? 1 : 0);
  const ordered = [...packs].sort((a, b) => rank(b) - rank(a));
  const rows = ordered.map((pack) => [
    state(pack, project),
    bold(pack.name),
    dim(plural(pack.skills.length, "skill")),
    pack.supported ? pack.description : dim(`${pack.description} (${platformNote(pack)})`),
  ]);
  console.log(table(rows));
}

async function hookEvents(pack: Pack, agent: string): Promise<string | null> {
  const file = Bun.file(join(pack.dir, "hooks", `${agent}.json`));
  return (await file.exists()) ? `${agent}: ${Object.keys(await file.json()).join(", ")}` : null;
}

async function printPack(pack: Pack, project: Set<string>, projects: string[]): Promise<void> {
  const manual: string[] = [];
  const automatic: string[] = [];
  for (const skill of pack.skills) {
    (await isUserOnly(join(pack.dir, "skills", skill, "SKILL.md")) ? manual : automatic).push(skill);
  }
  const requires = Object.entries(pack.requires).map(([command, install]) =>
    Bun.which(command) ? `${command} ${green("✓")}` : `${command} ${red("missing")}${install ? `: ${install}` : ""}`,
  );
  const hooks = (await Promise.all(["claude", "codex"].map((agent) => hookEvents(pack, agent)))).filter(Boolean);
  const rows: [string, string[]][] = [
    ["requires", requires],
    ["setup", pack.setup],
    ["manual", manual],
    ["automatic", automatic],
    ["agents", pack.agents],
    ["rules", (await Bun.file(join(pack.dir, "rules.md")).exists()) ? ["rules.md"] : []],
    ["hooks", hooks.length > 0 ? [(hooks as string[]).join("; ")] : []],
    ["mods", pack.mods],
    ["plugins", pack.claudePlugins.map((plugin) => `${plugin.id} from ${plugin.marketplace}`)],
    ["projects", projects],
  ];
  console.log(`${bold(pack.name)} ${state(pack, project)}\n${pack.description}\n`);
  console.log(table(rows.filter(([, values]) => values.length > 0).map(([label, values]) => [dim(label), values.join(", ")])));
  if (!pack.active && !project.has(pack.name)) {
    console.log(dim(`\nTurn it on with \`paq on ${pack.name}\`, or \`--scope project\` for this project only.`));
  }
}

export const packCommands: Command[] = [
    {
      name: "list",
      summary: "Every pack: on for the user, on for this project, or off.",
      run: async () => {
        const { packs, project } = await load();
        printList(packs, project);
      },
    },
    {
      name: "show",
      args: "[pack]",
      summary: "What a pack brings: requirements, skills, agents, rules, hooks, mods, plugins. Without a name, list the packs.",
      run: async ([name]) => {
        const { paths, packs, project } = await load();
        if (!name) return printList(packs, project);
        const [found] = known(packs, [name]);
        const projects = (await listProjects(paths)).filter((entry) => entry.packs.includes(name)).map((entry) => entry.root);
        if (found) await printPack(found, project, projects);
      },
    },
    {
      name: "on",
      args: "<pack>... [--scope user|project]",
      summary: "Turn packs on for the user (default) or for the current project, offering to install what they need.",
      run: async (args) => {
        const { scope, names } = parseScope(args);
        const { packs, active, project } = await load();
        const chosen = supported(known(packs, names));
        if (scope === "project") projectReady(chosen, active);
        const current = scope === "user" ? active : project;
        await activate(new Set([...current, ...chosen.map((pack) => pack.name)]), scope);
      },
    },
    {
      name: "off",
      args: "<pack>... [--scope user|project]",
      summary: "Turn packs off for the user (default) or for the current project. Their files stay in packs/.",
      run: async (args) => {
        const { scope, names } = parseScope(args);
        const { packs, active, project } = await load();
        const removed = new Set(known(packs, names).map((pack) => pack.name));
        const current = scope === "user" ? active : project;
        await activate(new Set([...current].filter((name) => !removed.has(name))), scope);
      },
    },
    {
      name: "select",
      args: "[--scope user|project]",
      summary: "Choose the active packs of the user or of the current project in a checklist.",
      run: async (args) => {
        const { scope } = parseScope(args);
        const { packs, active, project } = await load();
        const selected = await choose(packs, scope === "user" ? active : project);
        if (!selected) return;
        if (scope === "project") projectReady(packs.filter((pack) => selected.has(pack.name) && !project.has(pack.name)), active);
        await activate(selected, scope);
      },
    },
    {
      name: "new",
      args: "<pack> <description>",
      summary: "Create an empty pack.",
      run: async ([name, ...words]) => {
        if (!name || words.length === 0) throw new UsageError("Give a name and a description.");
        if (!/^[a-z0-9-]+$/.test(name)) throw new Error("Pack names use a-z, 0-9 and -.");
        const { paths, packs } = await load();
        if (packs.some((candidate) => candidate.name === name)) throw new Error(`Pack ${name} already exists.`);
        const dir = await createPack(paths, name, words.join(" "));
        console.log(`Created ${dir}. Add skills with \`paq skill add <repo> --pack ${name}\`.`);
      },
    },
    {
      name: "delete",
      args: "<pack>...",
      summary: "Turn packs off, untrack their skills and remove their folders.",
      run: async (names) => {
        const { paths, packs, active } = await load();
        const doomed = known(packs, names);
        await writeConfig(paths, [...active].filter((name) => !names.includes(name)));
        await apply(paths);
        const kept = new Set(packs.filter((candidate) => !doomed.includes(candidate)).flatMap((candidate) => candidate.skills));
        const orphans = doomed.flatMap((candidate) => candidate.skills).filter((skill) => !kept.has(skill));
        await untrackSkills(paths, orphans, { strict: false });
        for (const candidate of doomed) await rm(candidate.dir, { recursive: true });
        await forgetPacks(paths, names);
        console.log(`Deleted ${names.join(", ")}. Commit the repo to keep the change.`);
      },
    },
    {
      name: "add",
      args: "<owner/repo[/pack][@ref] | git URL | folder> [--pack <name>] [--as <name>]",
      summary: "Copy a pack from GitHub, a git URL or a folder into your packs, and track it for `paq sync`.",
      run: async ([source, ...rest]) => {
        if (!source || source.startsWith("--")) throw new UsageError("Give a source.");
        const paths = await loadPaths();
        const { name } = await addPack(paths, source, { pack: option(rest, "--pack"), as: option(rest, "--as") });
        const [added] = (await listPacks(paths)).filter((candidate) => candidate.name === name);
        console.log(`${green("✓")} ${bold(name)} added from ${source}${added ? `: ${await contents(added)}` : ""}`);
        console.log(dim(`Turn it on with \`paq on ${name}\`, or \`--scope project\` for this project only.`));
      },
    },
    {
      name: "untrack",
      args: "<pack>...",
      summary: "Stop syncing packs with their source so they become yours to adapt.",
      run: async (names) => {
        if (names.length === 0) throw new UsageError("Name at least one pack.");
        const paths = await loadPaths();
        const lock = await readPackLock(paths);
        const untracked = names.filter((name) => lock.packs[name]);
        if (untracked.length === 0) throw new Error(`${names.join(", ")} not tracked from a source.`);
        await forgetPacks(paths, untracked);
        console.log(`No longer synced: ${untracked.join(", ")}`);
      },
    },
];

async function forgetPacks(paths: Paths, names: string[]): Promise<void> {
  const lock = await readPackLock(paths);
  for (const name of names) delete lock.packs[name];
  await writePackLock(paths, lock);
}

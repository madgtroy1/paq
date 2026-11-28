import { join } from "node:path";
import { type Command, table, UsageError } from "../lib/cli";
import { linkTarget } from "../lib/links";
import { isUserOnly } from "../lib/manual";
import { listPacks } from "../lib/packs";
import { loadPaths } from "../lib/paths";
import { findSkills, listSkills, parseFrontmatter, type SkillInfo } from "../lib/skills";
import { bold, dim, green, plural, truncate, visibleLength, yellow } from "../lib/style";
import { add } from "./add";
import { adopt } from "./adopt";
import { untrack } from "./untrack";

async function show(name: string): Promise<void> {
  const paths = await loadPaths();
  const info = (await listSkills(paths)).find((skill) => skill.name === name);
  const pack = (await listPacks(paths)).find((candidate) => candidate.name === info?.pack);
  if (!info || !pack) throw new Error(`Unknown skill: ${name}. Run \`paq skill list\`.`);

  const file = join(pack.dir, "skills", name, "SKILL.md");
  const { fields } = parseFrontmatter(await Bun.file(file).text());
  const linked = (await linkTarget(join(paths.skills, name))) !== null;
  console.log(`${name}\n${fields.description ?? ""}\n`);
  console.log(
    table([
      ["pack", `${pack.name} (${pack.active ? "on" : "off"})`],
      ["source", info.source ? `${info.source}, synced by \`paq sync\`` : "own"],
      ["invoked", (await isUserOnly(file)) ? `by the user only: /${name}` : "by the user or the agent"],
      ["loaded", linked ? "yes, from the next session" : "no, its pack is off"],
      ["checks", info.issues.join(", ") || "ok"],
      ["path", file],
    ]),
  );
}

type Line = { cells: string[]; description: string };

function printLines(lines: Line[]): void {
  const columns = table(lines.map((line) => line.cells)).split("\n");
  const prefix = Math.max(...columns.map(visibleLength));
  const room = (process.stdout.columns ?? 120) - prefix - 2;
  columns.forEach((cells, index) => {
    const description = lines[index]?.description ?? "";
    const padded = cells + " ".repeat(prefix - visibleLength(cells));
    console.log(description && room > 20 ? `${padded}  ${dim(truncate(description, room))}` : cells);
  });
}

function invocation(info: SkillInfo): string {
  return info.manual ? "manual" : "auto";
}

async function list(args: string[]): Promise<void> {
  const pack = args.find((arg) => !arg.startsWith("--"));
  const showSource = ["--source", "--own", "--tracked"].some((flag) => args.includes(flag));
  const showIssues = args.includes("--issues");
  const skills = (await listSkills(await loadPaths())).filter(
    (info) =>
      (!pack || info.pack === pack) &&
      (!args.includes("--own") || !info.source) &&
      (!args.includes("--tracked") || info.source) &&
      (!showIssues || info.issues.length > 0),
  );
  if (skills.length === 0) return console.log(dim("No skills match."));

  const lines: Line[] = [];
  for (const name of [...new Set(skills.map((info) => info.pack))]) {
    const inPack = skills.filter((info) => info.pack === name);
    const active = inPack[0]?.active ?? false;
    lines.push({ cells: [`${bold(name)} ${active ? green("on") : dim("off")}`, "", ...(showSource ? [""] : [])], description: "" });
    for (const info of inPack) {
      const cells = [`  ${active ? info.name : dim(info.name)}`, dim(invocation(info))];
      if (showSource) cells.push(dim(info.source ?? "own"));
      const description = showIssues ? info.issues.join(", ") : info.description;
      lines.push({ cells, description: showIssues ? yellow(description) : description });
    }
  }
  printLines(lines);
  console.log(dim(`\n${plural(skills.length, "skill")}. Search with \`paq skill find <words>\`, details with \`paq skill show <skill>\`.`));
}

async function find(words: string[]): Promise<void> {
  if (words.length === 0) throw new UsageError("Give one or more words to search for.");
  const matches = findSkills(await listSkills(await loadPaths()), words.join(" "));
  if (matches.length === 0) return console.log(dim("No skill matches. Try another word."));
  printLines(
    matches.map((info) => ({
      cells: [`${info.pack}/${bold(info.name)}`, dim(invocation(info)), info.active ? green("on") : dim("off")],
      description: info.description,
    })),
  );
  const off = [...new Set(matches.filter((info) => !info.active).map((info) => info.pack))];
  if (off.length > 0) console.log(dim(`\nTurn a pack on with \`paq on ${off.join(" ")}\`.`));
}

export const skill: Command = {
  name: "skill",
  summary: "List, inspect, add, adopt and untrack skills.",
  commands: [
    {
      name: "list",
      args: "[pack] [--source | --own | --tracked] [--issues]",
      summary: "Skills grouped by pack with who can invoke them and what they do; --source and --issues show maintenance details.",
      run: list,
    },
    {
      name: "find",
      args: "<words>...",
      summary: "Search every skill, in every pack, by name and description.",
      run: find,
    },
    {
      name: "show",
      args: "<skill>",
      summary: "A skill's pack, source, invocation, load state, checks and path.",
      run: async ([name]) => {
        if (!name) throw new UsageError("Name a skill.");
        await show(name);
      },
    },
    {
      name: "add",
      args: "<owner/repo | url> [--skill <name>] [--pack <pack>] [--verbose]",
      summary: "Install a skill from GitHub into a pack and track its upstream.",
      run: add,
    },
    {
      name: "adopt",
      args: "[--pack <pack>] [--from <folder>]",
      summary: "File skills another tool installed in ~/.agents/skills or ~/.claude/skills into a pack.",
      run: adopt,
    },
    {
      name: "untrack",
      args: "<skill>...",
      summary: "Stop syncing skills with upstream so they become yours to adapt.",
      run: untrack,
    },
  ],
};

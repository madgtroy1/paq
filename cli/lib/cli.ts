import { bold, dim, visibleLength } from "./style";

export type Command = {
  name: string;
  summary: string;
  version?: string;
  args?: string;
  run?: (args: string[]) => Promise<void>;
  commands?: Command[];
};

export class UsageError extends Error {}

const helpWords = new Set(["help", "--help", "-h"]);

export function table(rows: string[][]): string {
  const widths = rows[0]?.map((_, column) => Math.max(...rows.map((row) => visibleLength(row[column] ?? "")))) ?? [];
  const pad = (cell: string, column: number) => cell + " ".repeat((widths[column] ?? 0) - visibleLength(cell));
  return rows.map((row) => row.map(pad).join("  ").trimEnd()).join("\n");
}

function signature(command: Command): string {
  return command.args ? `${command.name} ${command.args}` : command.name;
}

export function help(command: Command, path: string): string {
  if (!command.commands) {
    return `${bold("Usage:")} ${path}${command.args ? ` ${command.args}` : ""}\n\n${command.summary}`;
  }
  const rows = command.commands.map((sub) => [`  ${signature(sub)}`, dim(sub.summary)]);
  return [
    command.summary,
    `${bold("Usage:")} ${path} <command>`,
    `${bold("Commands:")}\n${table(rows)}`,
    dim(`Run \`${path} <command> help\` for details.${command.version ? ` \`${path} --version\` prints the version.` : ""}`),
  ].join("\n\n");
}

export async function dispatch(command: Command, args: string[], path = command.name): Promise<void> {
  const [first, ...rest] = args;
  if (command.version && (first === "--version" || first === "-v")) return console.log(command.version);
  if (command.commands) {
    if (first === undefined || helpWords.has(first)) return console.log(help(command, path));
    const sub = command.commands.find((candidate) => candidate.name === first);
    if (!sub) throw new Error(`Unknown command: ${path} ${first}\n\n${help(command, path)}`);
    return dispatch(sub, rest, `${path} ${sub.name}`);
  }
  if (first !== undefined && helpWords.has(first)) return console.log(help(command, path));
  try {
    await command.run?.(args);
  } catch (error) {
    if (error instanceof UsageError) throw new Error(`${error.message}\n\n${help(command, path)}`);
    throw error;
  }
}

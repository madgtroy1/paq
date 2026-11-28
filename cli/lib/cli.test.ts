import { expect, spyOn, test } from "bun:test";
import { type Command, dispatch, UsageError } from "./cli";

const ran: string[][] = [];
const root: Command = {
  name: "paq",
  summary: "Agent setup.",
  version: "1.2.3",
  commands: [
    {
      name: "pack",
      summary: "Manage packs.",
      commands: [
        {
          name: "on",
          args: "<pack>...",
          summary: "Turn packs on.",
          run: async (args) => {
            if (args.length === 0) throw new UsageError("Name at least one pack.");
            ran.push(args);
          },
        },
      ],
    },
  ],
};

function captureLog(): string[] {
  const lines: string[] = [];
  spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
  return lines;
}

test("a command with subcommands prints its help when called alone or with help", async () => {
  const lines = captureLog();
  await dispatch(root, []);
  await dispatch(root, ["pack", "--help"]);
  expect(lines[0]).toContain("Usage: paq <command>");
  expect(lines[1]).toContain("on <pack>...  Turn packs on.");
});

test("a leaf runs with its arguments, and a usage error shows its help", async () => {
  await dispatch(root, ["pack", "on", "dev", "design"]);
  expect(ran.at(-1)).toEqual(["dev", "design"]);
  await expect(dispatch(root, ["pack", "on"])).rejects.toThrow("Usage: paq pack on <pack>...");
  await expect(dispatch(root, ["pakc"])).rejects.toThrow("Unknown command: paq pakc");
});

test("--version and -v print the version", async () => {
  const lines = captureLog();
  await dispatch(root, ["--version"]);
  await dispatch(root, ["-v"]);
  expect(lines).toEqual(["1.2.3", "1.2.3"]);
});

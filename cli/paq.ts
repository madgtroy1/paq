#!/usr/bin/env bun
import { doctor } from "./commands/doctor";
import { init } from "./commands/init";
import { install } from "./commands/install";
import { packCommands } from "./commands/pack";
import { skill } from "./commands/skill";
import { sync } from "./commands/sync";
import { type Command, dispatch } from "./lib/cli";
import { red } from "./lib/style";
import { version } from "../package.json";

const paq: Command = {
  name: "paq",
  summary: "Packs of skills, agents, rules, hooks and mods for Claude Code and Codex, turned on per user or per project.",
  version,
  commands: [...packCommands, skill, sync, doctor, init, install],
};

try {
  await dispatch(paq, process.argv.slice(2));
} catch (error) {
  console.error(`${red("✗")} ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

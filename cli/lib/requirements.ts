import * as prompt from "@clack/prompts";
import { $ } from "bun";
import type { Pack } from "./packs";

async function shell(command: string, quiet: boolean): Promise<boolean> {
  const run = $`${{ raw: command }}`.nothrow();
  return (await (quiet ? run.quiet() : run)).exitCode === 0;
}

export async function installRequirements(packs: Pack[], interactive = Boolean(process.stdin.isTTY)): Promise<void> {
  for (const pack of packs) {
    for (const [command, install] of Object.entries(pack.requires)) {
      if (Bun.which(command)) continue;

      if (!install) {
        prompt.log.warn(`${pack.name} needs ${command}; install it, then run \`paq doctor\`.`);
        continue;
      }
      const message = `${pack.name} needs ${command}: \`${install}\``;
      if (!interactive) {
        prompt.log.warn(message);
        continue;
      }
      const confirmed = await prompt.confirm({ message: `${message}. Install it now?` });
      if (confirmed === true && !(await shell(install, false))) {
        prompt.log.error(`Could not install ${command}`);
      }
    }
  }
}

export async function runSetup(packs: Pack[]): Promise<void> {
  for (const pack of packs) {
    for (const command of pack.setup) {
      if (!(await shell(command.replaceAll("${PACK_DIR}", pack.dir), true))) {
        prompt.log.error(`${pack.name} setup failed: ${command}`);
      }
    }
  }
}

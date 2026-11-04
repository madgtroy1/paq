import * as prompt from "@clack/prompts";
import { adoptSkill, findLooseSkills } from "../lib/adopt";
import { apply } from "../lib/apply";
import { readConfig, writeConfig } from "../lib/config";
import { createPack, listPacks, type Pack } from "../lib/packs";
import { loadPaths, type Paths } from "../lib/paths";
import { option } from "../lib/run";

const newPack = Symbol("new pack");

export async function adopt(args: string[]): Promise<void> {
  const paths = await loadPaths();
  const from = option(args, "--from");
  const loose = await findLooseSkills(paths, from ? [from] : []);
  if (loose.length === 0) return;

  const packs = await listPacks(paths);
  const active = new Set((await readConfig(paths))?.activePacks ?? []);
  const target = option(args, "--pack");

  for (const skill of loose) {
    const existing = packs.find((pack) => pack.skills.includes(skill.name));
    const name = existing?.name ?? target ?? (await choosePack(packs, skill.name));
    const known = packs.find((pack) => pack.name === name);
    const dir = known?.dir ?? (await createNewPack(paths, name));
    if (!known) active.add(name);

    await adoptSkill(skill, dir);
    if (!existing) prompt.log.success(`${skill.name} → packs/${name}/skills`);
  }
  await writeConfig(paths, active);
  await apply(paths);
}

async function createNewPack(paths: Paths, name: string): Promise<string> {
  const description = await prompt.text({ message: `Description of the ${name} pack` });
  if (prompt.isCancel(description)) throw new Error("Cancelled");
  return createPack(paths, name, description);
}

async function choosePack(packs: Pack[], skill: string): Promise<string> {
  const choice = await prompt.select<string | typeof newPack>({
    message: `Pack for ${skill}`,
    options: [
      ...packs.map((pack) => ({ value: pack.name, label: pack.name, hint: pack.description })),
      { value: newPack, label: "New pack" },
    ],
  });
  if (prompt.isCancel(choice)) throw new Error("Cancelled");
  if (choice !== newPack) return choice;

  const name = await prompt.text({
    message: "Pack name",
    validate: (value) => (/^[a-z0-9-]+$/.test(value ?? "") ? undefined : "Use a-z, 0-9 and -"),
  });
  if (prompt.isCancel(name)) throw new Error("Cancelled");
  return name;
}

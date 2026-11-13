import { exists, readdir } from "node:fs/promises";
import { join } from "node:path";
import { findLooseSkills } from "./adopt";
import { readConfig } from "./config";
import { linkTarget } from "./links";
import { listPacks } from "./packs";
import { readBlock } from "./block";
import type { Paths } from "./paths";
import { listProjects } from "./projects";
import { readPackLock } from "./remote";
import { renderHooks, renderRules } from "./render";
import { listSkills } from "./skills";

export type Finding = { area: string; level: "error" | "warn"; message: string; fix: string; details?: string[] };

async function brokenLinks(paths: Paths): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const directory of [paths.skills, paths.claudeSkills, paths.claudeAgents]) {
    for (const name of await readdir(directory).catch(() => [])) {
      const path = join(directory, name);
      const target = await linkTarget(path);
      if (target && !(await exists(path))) {
        findings.push({ area: "links", level: "error", message: `broken link ${path}`, fix: "run `paq install`" });
      }
    }
  }
  return findings;
}

function editedByHand(file: string, expected: string, actual: string | null): Finding[] {
  if (actual === expected) return [];
  return [
    {
      area: "generated files",
      level: "warn",
      message: actual === null ? `${file} is missing what paq generates` : `${file} differs from what paq generates`,
      fix: "move the change into the pack's rules.md or hooks, then run `paq on <pack>`",
    },
  ];
}

export async function diagnose(paths: Paths): Promise<Finding[]> {
  const packs = await listPacks(paths);
  const active = packs.filter((pack) => pack.active);
  const findings = await brokenLinks(paths);

  const names = new Set(packs.map((pack) => pack.name));
  for (const name of (await readConfig(paths))?.activePacks ?? []) {
    if (!names.has(name)) findings.push({ area: "packs", level: "warn", message: `active pack ${name} does not exist`, fix: `run \`paq off ${name}\`` });
  }

  const owners = new Map<string, string>();
  for (const pack of packs) {
    for (const skill of pack.skills) {
      const owner = owners.get(skill);
      if (owner) findings.push({ area: "packs", level: "error", message: `skill ${skill} is in ${owner} and ${pack.name}`, fix: "keep it in one pack" });
      owners.set(skill, pack.name);
    }
  }

  for (const pack of active) {
    for (const [command, install] of Object.entries(pack.requires)) {
      if (!Bun.which(command)) findings.push({ area: "requirements", level: "error", message: `${pack.name} needs ${command}`, fix: install ? `run \`${install}\`` : `install ${command} for this system` });
    }
  }

  for (const loose of await findLooseSkills(paths)) {
    findings.push({ area: "skills", level: "warn", message: `${loose.name} is installed outside any pack`, fix: "run `paq skill adopt`" });
  }

  const lock = (await Bun.file(paths.packsLock).json()) as { skills: Record<string, unknown> };
  for (const name of Object.keys(lock.skills).filter((skill) => !owners.has(skill))) {
    findings.push({ area: "skills", level: "warn", message: `${name} is tracked but in no pack`, fix: `run \`paq skill untrack ${name}\`` });
  }

  for (const project of await listProjects(paths)) {
    for (const name of project.packs) {
      const pack = packs.find((candidate) => candidate.name === name);
      if (!pack) {
        findings.push({ area: "projects", level: "warn", message: `${project.root} uses unknown pack ${name}`, fix: `run \`paq off ${name} --scope project\` there` });
      } else if (pack.active) {
        findings.push({ area: "projects", level: "warn", message: `${name} is on for the user and in ${project.root}`, fix: `run \`paq off ${name} --scope project\` there` });
      }
    }
  }

  for (const name of Object.keys((await readPackLock(paths)).packs).filter((pack) => !names.has(pack))) {
    findings.push({ area: "packs", level: "warn", message: `${name} is tracked in pack-lock.json but its folder is gone`, fix: `run \`paq untrack ${name}\`` });
  }

  const rules = await renderRules(active);
  for (const file of [paths.claudeRules, paths.codexRules]) {
    findings.push(...editedByHand(file, rules.trim(), await readBlock(file)));
  }
  const hooks = `${JSON.stringify(await renderHooks(active, "codex"), null, 2)}\n`;
  findings.push(...editedByHand(paths.codexHooks, hooks, await Bun.file(paths.codexHooks).text().catch(() => null)));

  const offStandard = (await listSkills(paths)).filter((skill) => !skill.source && skill.issues.length > 0);
  if (offStandard.length > 0) {
    findings.push({
      area: "standard",
      level: "warn",
      message: `${offStandard.length} own skills miss the standard`,
      fix: "rework them with the skill-manager skill (`paq on authoring`)",
      details: offStandard.map((skill) => `${skill.pack}/${skill.name}: ${skill.issues.join(", ")}`),
    });
  }
  return findings;
}

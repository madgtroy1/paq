import { join } from "node:path";
import { listPacks } from "./packs";
import type { Paths } from "./paths";

export type SkillInfo = {
  pack: string;
  name: string;
  description: string;
  manual: boolean;
  active: boolean;
  source: string | null;
  issues: string[];
};

type Frontmatter = { fields: Record<string, string>; body: string };

const blockScalars = new Set([">", ">-", "|", "|-"]);

export function parseFrontmatter(text: string): Frontmatter {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!match) return { fields: {}, body: text };

  const fields: Record<string, string> = {};
  const lines = (match[1] ?? "").split("\n");
  for (let index = 0; index < lines.length; index++) {
    const field = /^([\w-]+):\s*(.*)$/.exec(lines[index] ?? "");
    if (!field) continue;
    const [, key = "", raw = ""] = field;
    let value = raw.replace(/^["']|["']$/g, "");
    if (blockScalars.has(raw)) {
      const block = [];
      while (lines[index + 1]?.startsWith(" ")) block.push(lines[++index]?.trim());
      value = block.join(" ");
    }
    fields[key] = value;
  }
  return { fields, body: match[2] ?? "" };
}

export function checkSkill({ fields, body }: Frontmatter): string[] {
  const issues = [];
  const description = fields.description ?? "";
  const bodyLines = body.split("\n").filter((line) => line.trim() !== "").length;
  if (bodyLines > 40) issues.push(`body ${bodyLines} lines`);
  if (description.length < 50 || description.length > 300) issues.push(`description ${description.length} chars`);
  if (!/\bUse (when|for|whenever)\b/i.test(description)) issues.push("no Use when");
  return issues;
}

export async function listSkills(paths: Paths): Promise<SkillInfo[]> {
  const lock = (await Bun.file(paths.packsLock).json()) as { skills: Record<string, { source?: string }> };
  const skills: SkillInfo[] = [];
  for (const pack of await listPacks(paths)) {
    for (const name of pack.skills) {
      const frontmatter = parseFrontmatter(await Bun.file(join(pack.dir, "skills", name, "SKILL.md")).text());
      skills.push({
        pack: pack.name,
        name,
        description: frontmatter.fields.description ?? "",
        manual: frontmatter.fields["disable-model-invocation"] === "true",
        active: pack.active,
        source: lock.skills[name]?.source ?? null,
        issues: checkSkill(frontmatter),
      });
    }
  }
  return skills;
}

export function findSkills(skills: SkillInfo[], query: string): SkillInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const inName = (skill: SkillInfo) => words.every((word) => skill.name.includes(word));
  return skills
    .filter((skill) => words.every((word) => `${skill.name} ${skill.description}`.toLowerCase().includes(word)))
    .sort((a, b) => Number(inName(b)) - Number(inName(a)) || Number(b.active) - Number(a.active));
}

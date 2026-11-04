import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Pack } from "./packs";

const claudeFlag = "disable-model-invocation: true";
const codexPolicy = "policy:\n  allow_implicit_invocation: false\n";

async function flagClaude(file: string): Promise<void> {
  if (await isUserOnly(file)) return;
  const text = await Bun.file(file).text();
  const flagged = text
    .replace(/^disable-model-invocation:.*\n/m, "")
    .replace(/^(---\n(?:.*\n)*?name:[^\n]*\n)/, `$1${claudeFlag}\n`);
  await Bun.write(file, flagged);
}

async function flagCodex(file: string): Promise<void> {
  const existing = Bun.file(file);
  const text = (await existing.exists()) ? await existing.text() : "";
  if (/allow_implicit_invocation:\s*false/.test(text)) return;
  const kept = text.replace(/^policy:\n(?: .*\n?)*/m, "").trimEnd();
  await Bun.write(file, kept ? `${kept}\n\n${codexPolicy}` : codexPolicy);
}

export async function isUserOnly(file: string): Promise<boolean> {
  const frontmatter = (await Bun.file(file).text()).split("\n---")[0] ?? "";
  return /^disable-model-invocation:\s*true\s*$/m.test(frontmatter);
}

export async function enforceManual(packs: Pack[]): Promise<void> {
  for (const pack of packs) {
    for (const skill of pack.skills) {
      const dir = join(pack.dir, "skills", skill);
      const file = join(dir, "SKILL.md");
      if (!(await Bun.file(file).exists())) continue;
      if (pack.manual.includes(skill)) await flagClaude(file);
      if (!(await isUserOnly(file))) continue;
      await mkdir(join(dir, "agents"), { recursive: true });
      await flagCodex(join(dir, "agents", "openai.yaml"));
    }
  }
}

import { mkdir, rm } from "node:fs/promises";
import { dirname } from "node:path";

const blockStart = "<!-- paq:start -->";
const blockEnd = "<!-- paq:end -->";
const inner = `${blockStart}\\n?([\\s\\S]*?)\\n?${blockEnd}`;
const pattern = new RegExp(inner);
const surrounded = new RegExp(`\\s*${inner}\\s*`);

async function readText(file: string): Promise<string> {
  const handle = Bun.file(file);
  return (await handle.exists()) ? handle.text() : "";
}

export async function readBlock(file: string): Promise<string | null> {
  return (await readText(file)).match(pattern)?.[1] ?? null;
}

// Replaces only the paq block in place, so whatever else the file holds stays as written. `replaceAll` drops the rest too.
export async function writeBlock(file: string, content: string | null, replaceAll = false): Promise<void> {
  const current = await readText(file);
  const existing = replaceAll ? "" : current;
  const block = content ? `${blockStart}\n${content.trim()}\n${blockEnd}` : "";
  const next = pattern.test(existing)
    ? existing.replace(surrounded, (match) => {
        const before = match.startsWith(blockStart) ? "" : "\n\n";
        return block ? `${before}${block}\n\n` : "\n\n";
      }).trim()
    : [existing.trim(), block].filter(Boolean).join("\n\n");
  if (next === "") return rm(file, { force: true });
  if (`${next}\n` === current) return;
  await mkdir(dirname(file), { recursive: true });
  await Bun.write(file, `${next}\n`);
}

import { homedir } from "node:os";
import { join, resolve } from "node:path";

export type Paths = ReturnType<typeof resolvePaths>;

const engine = resolve(import.meta.dir, "../..");

export function configFile(home = homedir()): string {
  return join(home, ".agents", "paq.json");
}

export function resolvePaths(home: string, root: string) {
  const agents = join(home, ".agents");
  return {
    home,
    root,
    packs: join(root, "packs"),
    packsLock: join(root, ".skill-lock.json"),
    packLock: join(root, "pack-lock.json"),
    engineSkill: join(engine, "skill"),
    agents,
    skills: join(agents, "skills"),
    lock: join(agents, ".skill-lock.json"),
    config: configFile(home),
    projects: join(agents, "projects.json"),
    build: join(agents, "build"),
    generated: join(agents, "build", "generated.json"),
    backup: join(agents, "backup"),
    claudeSkills: join(home, ".claude", "skills"),
    claudeAgents: join(home, ".claude", "agents"),
    claudeRules: join(home, ".claude", "CLAUDE.md"),
    codexRules: join(home, ".codex", "AGENTS.md"),
    codexHooks: join(home, ".codex", "hooks.json"),
  };
}

export async function loadPaths(home = homedir()): Promise<Paths> {
  const file = Bun.file(configFile(home));
  const root = (await file.exists()) ? ((await file.json()) as { packs?: string }).packs : undefined;
  if (!root) throw new Error("No packs folder yet. Run `paq init <folder>` to create or register one.");
  return resolvePaths(home, root);
}

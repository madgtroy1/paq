# paq

The paq CLI. It reads a packs folder and generates everything agents read in `~/.agents`, `~/.claude`, `~/.codex` and in projects; the pack format and generated files are in `README.md`.

- Bun + TypeScript, strict. Entry: `cli/paq.ts`; one file per command in `cli/commands/`; shared logic in `cli/lib/`.
- Every command declares its name, arguments and summary as a `Command`; help comes from those, so keep summaries current.
- Paths come from `loadPaths()` in commands and `resolvePaths(home, root)` in tests; tests always use a temporary home and packs folder.
- Code that differs on Windows stays in `links.ts`, `packs.ts` (platforms, install commands) and `render.ts` (hook commands).
- `skill/SKILL.md` is the `paq` skill every install links; keep it in step with the commands.

Before committing:

```bash
bun run test && bun run typecheck
```

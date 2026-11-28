# Contributing

Open an issue before a large change, so we agree on the approach first.

1. Fork the repo and create a branch.
2. Install: `bun install`.
3. Make the change. Commands live in `cli/commands/`, shared logic in `cli/lib/`; `AGENTS.md` lists the conventions.
4. Run `bun run test && bun run typecheck`. Tests use a temporary home and packs folder, never yours.
5. Open a pull request that says what changes for the user.

Keep `skill/SKILL.md` and `README.md` in step with the commands you change.

---
name: paq
description: Manage the user's agent setup with the paq CLI - find, install, file, adapt and update skills, turn packs on per user or per project, create packs and fix what paq doctor reports. Use when the user wants a skill, a pack or a setup change, or a skill or hook does not behave.
---

Every skill, agent, rule, hook and mod comes from a pack: a folder in the packs repo with a `pack.json`. Run `paq` for the command list and `paq <command> help` before a command you have not used. Never copy or edit what paq generates in `~/.claude`, `~/.codex` or `~/.agents`, including the `<!-- paq:start -->` block of `CLAUDE.md` and `AGENTS.md`.

- Find before installing: `paq skill find <words>` searches every pack, on or off. When the match is in an off pack, offer `paq on <pack>`.
- Install from GitHub: `paq skill add <owner/repo> --skill <name> --pack <pack>`. Pick the pack whose `paq list` description fits the skill's domain; ask the user when none fits, and create one with `paq new <pack> "<description>"`.
- A skill installed by another tool lands outside the packs: `paq skill adopt --pack <pack>` files it.
- Take a whole pack from someone: `paq add <owner/repo/pack>` (or a git URL with `--pack <name>`), then `paq on <pack>`. `paq untrack <pack>` makes it the user's own.
- Turn packs on: `paq on <pack>` for every session, `paq on <pack> --scope project` for the current project only. Off is the same with `paq off`. Changes apply from the next agent session; say so.
- Adapt a tracked skill: run `paq skill untrack <skill>` first, then edit it in its pack. To make a tracked skill user-only without editing it, add it to the pack's `manual` list.
- Update: `paq sync` updates tracked packs and skills; then show the user `git diff packs` in the packs repo and let them keep or restore each change before committing.
- Health: `paq doctor` lists every problem with its fix. Errors (✗) break something; warnings (!) are housekeeping.

Report what changed, which pack it lives in, and when it takes effect.

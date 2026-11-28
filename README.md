<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.gif">
    <img src="assets/logo-light.gif" alt="paq" width="248">
  </picture>
</p>

<p align="center">
  <b>Packs for agents, quickly.</b><br>
  Skills, agents, rules, hooks and mods for Claude Code and Codex, grouped into packs you turn on for every session or for one project.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/paq-cli"><img src="https://img.shields.io/npm/v/paq-cli" alt="npm"></a>
  <a href="https://github.com/madgtroy1/paq/actions/workflows/ci.yml"><img src="https://github.com/madgtroy1/paq/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center"><img src="demo/demo.gif" alt="paq list, paq on, paq skill find and paq doctor in a terminal" width="800"></p>

A pack is a domain: dev, design, video… Turn it on and every agent session gets its skills, agents, rules and hooks. Turn it off and none of it is loaded. One packs folder, versioned with git, feeds Claude Code, Codex and OpenCode on macOS, Linux and Windows.

## Install

paq runs on [Bun](https://bun.sh).

```bash
bun add -g paq-cli             # or: npm i -g paq-cli
paq init ~/Developer/packs     # create a packs folder, or register an existing one
paq install                    # link it into ~/.claude, ~/.codex and ~/.agents
```

The latest `main`, from source: `bun add -g github:madgtroy1/paq`. Packs with agents need Developer Mode on Windows (Settings > System > For developers).

Try the example pack: `paq add madgtroy1/paq/examples/hello`, then `paq on hello`.

## Use

`paq`, or any command with subcommands, prints its help when run alone; `help`, `--help` and `-h` work everywhere.

```bash
paq list                       # every pack: on, on for this project, or off
paq show design                # requirements, skills (manual or automatic), agents, rules, hooks, mods, plugins
paq on ios                     # offers to install what the pack needs
paq on video --scope project   # only in the current project (git root, else this folder)
paq off ios
paq select                     # choose the active packs in a checklist
paq new video "Edit and publish short videos"
paq delete ios                 # turn it off, untrack its skills, remove its folder
paq add madgtroy1/packs/video  # copy someone's pack from GitHub (or a git URL, a folder) and track it
paq untrack video              # keep a pack as yours, without updates from its source
paq skill find logo            # search every pack by name and description
paq skill list [pack]          # what each skill does and who can invoke it; --source, --issues for maintenance
paq skill add owner/repo --skill name --pack design   # --verbose shows npx output
paq skill untrack name         # keep a skill as yours, without upstream updates
paq skill adopt                # file skills another tool installed into a pack
paq sync                       # pull updates of tracked packs and skills; --verbose shows npx output
paq doctor                     # check everything, with a fix for each problem
paq --version
```

Changes apply to the next agent session. Agents learn paq from a rule paq writes in `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`, and from the `paq` skill it always links.

## Packs

A packs folder holds `packs/<pack>/`, `.skill-lock.json` (the upstream sources of tracked skills) and `pack-lock.json` (the source and commit of each pack added with `paq add`). `paq sync` updates both.

```
packs/<pack>/
  pack.json        description; "requires": commands and how to install them, one string
                   or one per system ({ "darwin": "brew install x", "win32": "winget install x" });
                   "platforms": systems the pack runs on, e.g. ["darwin"];
                   "manual": skills only the user can invoke;
                   "setup": shell commands run when the pack turns on, on install and after sync;
                   "plugins": { "claude": [{ "marketplace": "owner/repo", "id": "plugin@marketplace" }] }
  skills/<skill>/  invoked on demand
  agents/*.md      Claude subagents
  rules.md         always loaded into CLAUDE.md and AGENTS.md
  hooks/claude.json, hooks/codex.json
                   hook groups by event; ${PACK_DIR} is the pack's folder;
                   a hook's commandWindows replaces its command on Windows
  mods/<mod>/      Claude Code mods
```

A skill lives in exactly one pack. A tracked skill stays identical to upstream: `sync` reinstalls it, so edit it only after `untrack`, or list it in `manual` to make it user-only.

## Scopes

A pack is on for the `user` (every session, the default) or for a `project`. A project pack is listed in the project's `.paq.json`. paq links its skills and agents into the project's `.claude/` and `.agents/`, writes its rules between `<!-- paq:start -->` and `<!-- paq:end -->` in the project's `CLAUDE.md` and `AGENTS.md`, puts its Claude hooks in a plugin generated for that project, and installs its mods and third-party plugins with `claude plugin install --scope project`. Codex gets a project pack's skills and rules. Turning the pack off removes exactly what it added.

paq keeps the projects it manages in `~/.agents/projects.json`, so every command refreshes them wherever you run it. On a new machine, run `paq install` inside a project to link its packs again.

## What paq generates

| For | File | From |
|---|---|---|
| Codex and `npx skills` | `~/.agents/skills/` | links to the skills of active packs, and the `paq` skill |
| Claude | `~/.claude/skills/`, `~/.claude/agents/` | links to the skills and agents of active packs |
| Claude | `~/.claude/CLAUDE.md` | the paq rule and the `rules.md` of active packs |
| Codex | `~/.codex/AGENTS.md`, `~/.codex/hooks.json` | the same rules, and `hooks/codex.json` of active packs |
| Claude | plugins in `~/.agents/build/claude/` | hooks and mods of active packs |

OpenCode reads the same skills from `~/.agents/skills` and the same rules from `~/.claude/CLAUDE.md`, as long as `~/.config/opencode/AGENTS.md` does not exist.

paq writes its rules between `<!-- paq:start -->` and `<!-- paq:end -->` in `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`. `~/.claude/settings.json` stays yours: paq only registers its plugins there through `claude plugin install`. Files it replaces are moved to `~/.agents/backup/` first. Settings live in `~/.agents/paq.json`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Released under the [MIT license](LICENSE).

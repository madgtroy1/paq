import type { Command } from "../lib/cli";
import { diagnose, type Finding } from "../lib/doctor";
import { loadPaths } from "../lib/paths";
import { capture } from "../lib/run";
import { bold, dim, green, plural, red, yellow } from "../lib/style";

async function claudePluginMissing(): Promise<boolean> {
  if (!Bun.which("claude")) return false;
  const plugins = JSON.parse(await capture(["claude", "plugin", "list", "--json"])) as { id: string; enabled: boolean }[];
  return !plugins.some((plugin) => plugin.id === "paq@paq" && plugin.enabled);
}

async function check(): Promise<void> {
  const findings: Finding[] = await diagnose(await loadPaths());
  if (await claudePluginMissing()) {
    findings.push({ area: "claude", level: "error", message: "the paq plugin is not enabled in Claude Code", fix: "run `paq install`" });
  }
  if (findings.length === 0) return console.log(`${green("✓")} Everything is in order.`);

  for (const area of [...new Set(findings.map((finding) => finding.area))]) {
    console.log(bold(area));
    for (const finding of findings.filter((candidate) => candidate.area === area)) {
      const mark = finding.level === "error" ? red("✗") : yellow("!");
      console.log(`  ${mark} ${finding.message}`);
      for (const detail of finding.details ?? []) console.log(`      ${detail}`);
      console.log(`    ${dim(`→ ${finding.fix}`)}`);
    }
  }
  const errors = findings.filter((finding) => finding.level === "error").length;
  const summary = `${plural(errors, "error")}, ${plural(findings.length - errors, "warning")}`;
  console.log(`\n${errors > 0 ? red(summary) : yellow(summary)}`);
  if (errors > 0) process.exitCode = 1;
}

export const doctor: Command = {
  name: "doctor",
  summary: "Check links, requirements, generated files, tracked skills and standards, with a fix for each problem.",
  run: check,
};

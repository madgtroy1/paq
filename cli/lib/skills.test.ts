import { expect, test } from "bun:test";
import { checkSkill, findSkills, parseFrontmatter, type SkillInfo } from "./skills";

test("reads plain and folded descriptions", () => {
  expect(parseFrontmatter('---\nname: a\ndescription: "Short one."\n---\nBody').fields.description).toBe("Short one.");
  const folded = parseFrontmatter("---\nname: a\ndescription: >-\n  First line\n  second line.\nother: x\n---\n");
  expect(folded.fields.description).toBe("First line second line.");
  expect(folded.fields.other).toBe("x");
});

test("flags long bodies, out-of-range descriptions and missing triggers", () => {
  const good = `Does one precise job for the user, end to end. Use when the user asks for it.`;
  expect(checkSkill({ fields: { description: good }, body: "step\n".repeat(10) })).toEqual([]);
  expect(checkSkill({ fields: { description: "Too short." }, body: "line\n".repeat(41) })).toEqual([
    "body 41 lines",
    "description 10 chars",
    "no Use when",
  ]);
});

test("search matches every word in name or description, name matches and active packs first", () => {
  const skill = (pack: string, name: string, description: string, active: boolean): SkillInfo => ({
    pack, name, description, active, manual: false, source: null, issues: [],
  });
  const skills = [
    skill("ios", "app-icon", "Generate an app icon and a logo variant.", false),
    skill("design", "brand", "Logo and identity design.", true),
    skill("design", "logo-design", "Professional marks.", true),
    skill("dev", "commit", "Commit changes.", true),
  ];
  expect(findSkills(skills, "LOGO").map((match) => match.name)).toEqual(["logo-design", "brand", "app-icon"]);
  expect(findSkills(skills, "logo icon").map((match) => match.name)).toEqual(["app-icon"]);
});

import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolvePaths, type Paths } from "./paths";
import { addPack, parseSource, readPackLock, updatePacks } from "./remote";
import { tryCapture } from "./run";

let home: string;
let paths: Paths;
let source: string;

async function write(file: string, content: string): Promise<void> {
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, content);
}

async function commit(message: string): Promise<void> {
  await tryCapture(["git", "-C", source, "add", "-A"]);
  await tryCapture(["git", "-C", source, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", message]);
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "paq-remote-"));
  paths = resolvePaths(home, join(home, "mine"));
  source = join(home, "theirs");
  await mkdir(paths.packs, { recursive: true });
  await write(join(source, "packs", "video", "pack.json"), JSON.stringify({ description: "video" }));
  await write(join(source, "packs", "video", "skills", "editing", "SKILL.md"), "v1");
  await write(join(source, "packs", "ios", "pack.json"), JSON.stringify({ description: "ios" }));
  await tryCapture(["git", "init", "-q", source]);
  await commit("packs");
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

test("sources read as GitHub repos with an optional pack and ref, URLs or folders", () => {
  expect(parseSource("madgtroy1/packs/video@v2")).toEqual({ url: "https://github.com/madgtroy1/packs.git", path: "video", ref: "v2" });
  expect(parseSource("github:madgtroy1/video")).toEqual({ url: "https://github.com/madgtroy1/video.git", path: null, ref: null });
  expect(parseSource("git@gitlab.com:me/packs.git").url).toBe("git@gitlab.com:me/packs.git");
  expect(() => parseSource("packs")).toThrow("owner/repo");
});

test("a pack is copied from its source, tracked, and updated by sync", async () => {
  await addPack(paths, source, { pack: "video" });
  expect(await readFile(join(paths.packs, "video", "skills", "editing", "SKILL.md"), "utf8")).toBe("v1");
  expect((await readPackLock(paths)).packs.video?.path).toBe("packs/video");

  expect(await updatePacks(paths)).toEqual([]);
  await write(join(source, "packs", "video", "skills", "editing", "SKILL.md"), "v2");
  await commit("update");
  expect(await updatePacks(paths)).toEqual(["video"]);
  expect(await readFile(join(paths.packs, "video", "skills", "editing", "SKILL.md"), "utf8")).toBe("v2");
});

test("a pack is found at any path the source names", async () => {
  await write(join(source, "examples", "hello", "pack.json"), JSON.stringify({ description: "hello" }));
  await commit("example");
  expect(await addPack(paths, source, { pack: "examples/hello" })).toMatchObject({ name: "hello" });
  expect((await readPackLock(paths)).packs.hello?.path).toBe("examples/hello");
});

test("adding asks for a pack when the source has several, and never overwrites one", async () => {
  await expect(addPack(paths, source)).rejects.toThrow("Several packs there, name one: ios, video.");
  await expect(addPack(paths, source, { pack: "tv" })).rejects.toThrow("No pack tv there");
  await addPack(paths, source, { pack: "video" });
  await expect(addPack(paths, source, { pack: "video" })).rejects.toThrow("already exists");
  await addPack(paths, source, { pack: "video", as: "clips" });
  expect(Object.keys((await readPackLock(paths)).packs)).toEqual(["clips", "video"]);
});

test("a plain folder is copied, and sync copies it again when its content changes", async () => {
  const folder = join(home, "loose", "hello");
  await write(join(folder, "pack.json"), JSON.stringify({ description: "hello" }));
  await write(join(folder, "skills", "hi", "SKILL.md"), "v1");
  expect(await addPack(paths, folder)).toMatchObject({ name: "hello" });
  expect(await readFile(join(paths.packs, "hello", "skills", "hi", "SKILL.md"), "utf8")).toBe("v1");

  expect(await updatePacks(paths)).toEqual([]);
  await write(join(folder, "skills", "hi", "SKILL.md"), "v2");
  expect(await updatePacks(paths)).toEqual(["hello"]);
  expect(await readFile(join(paths.packs, "hello", "skills", "hi", "SKILL.md"), "utf8")).toBe("v2");
});

test("a folder inside a repo is read from the repo at that path and follows its commits", async () => {
  expect(await addPack(paths, join(source, "packs", "video"))).toMatchObject({ name: "video" });
  expect(await readFile(join(paths.packs, "video", "skills", "editing", "SKILL.md"), "utf8")).toBe("v1");

  await write(join(source, "packs", "video", "skills", "editing", "SKILL.md"), "v2");
  await commit("update");
  expect(await updatePacks(paths)).toEqual(["video"]);
  expect(await readFile(join(paths.packs, "video", "skills", "editing", "SKILL.md"), "utf8")).toBe("v2");
});

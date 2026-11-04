import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pack } from "./packs";
import { runSetup } from "./requirements";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "paq-setup-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("setup commands run in a portable shell with the pack folder resolved", async () => {
  const pack = { name: "video", dir, setup: ['cd "${PACK_DIR}" && echo ready > out.txt'] } as Pack;

  await runSetup([pack]);

  expect((await readFile(join(dir, "out.txt"), "utf8")).trim()).toBe("ready");
});

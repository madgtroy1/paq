type Options = { cwd?: string; quiet?: boolean };

export async function run(command: string[], { cwd, quiet = false }: Options = {}): Promise<boolean> {
  const output = quiet ? "ignore" : "inherit";
  const child = Bun.spawn(command, { cwd, stdio: ["inherit", output, output] });
  return (await child.exited) === 0;
}

export async function tryCapture(command: string[], cwd?: string): Promise<{ ok: boolean; output: string }> {
  const child = Bun.spawn(command, { cwd, stdio: ["ignore", "pipe", "pipe"] });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { ok: code === 0, output: stdout + stderr };
}

export async function capture(command: string[]): Promise<string> {
  const child = Bun.spawn(command, { stdio: ["ignore", "pipe", "pipe"] });
  const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  if (code !== 0) throw new Error(`${command.join(" ")} failed`);
  return stdout;
}

export function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

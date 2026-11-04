import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';

/**
 * Cross-platform process spawning for the npm / npx shims.
 *
 * Node 18.20+, 20.12+ and 22+ refuse to spawn a `.cmd` or `.bat` file without a
 * shell (the CVE-2024-27980 fix), so on Windows these commands must run through
 * cmd.exe. Node does not quote arguments when `shell: true` is used, so we quote
 * them here — the Command Center passes values that genuinely contain spaces,
 * such as `--project=Google Chrome`.
 */

/** Quotes one argument for cmd.exe. Returns it unchanged when quoting is unnecessary. */
export function quoteForCmd(arg: string): string {
  if (arg === '') return '""';
  if (!/[\s"^&|<>()]/.test(arg)) return arg;
  // Inside double quotes cmd.exe treats most metacharacters literally; an
  // embedded double quote is the one case that still needs escaping.
  return `"${arg.replace(/"/g, '\\"')}"`;
}

export function spawnCommand(
  command: string,
  args: string[],
  options: SpawnOptions = {},
): ChildProcess {
  if (process.platform === 'win32') {
    return spawn(quoteForCmd(command), args.map(quoteForCmd), {
      ...options,
      shell: true,
      windowsHide: true,
    });
  }
  return spawn(command, args, { ...options, windowsHide: true });
}

/** Renders the command as a user would type it, for display in the UI. */
export function displayCommand(command: string, args: string[]): string {
  return [command, ...args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
}

import { spawn, type ChildProcess } from 'node:child_process';
import { spawnCommand } from './spawn.js';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { NPM_CMD, paths } from '../config.js';
import type { EnvironmentDefinition, ExecutionOptions, SuiteDefinition } from '../types.js';

export interface BuiltCommand {
  cmd: string;
  args: string[];
  display: string;
  env: Record<string, string>;
  eventsFile: string;
}

export const DEFAULT_OPTIONS: ExecutionOptions = {
  video: false,
  screenshots: true,
  trace: true,
  retryFailed: false,
  parallel: true,
  headed: false,
};

/**
 * Builds the command the Command Center runs.
 *
 * It always goes through an EXISTING npm script from the framework's
 * package.json (`npm run test:smoke -- <flags>`), so the framework stays the
 * single source of truth for how tests are invoked. Extra flags are appended
 * after `--`, which npm forwards to Playwright verbatim.
 *
 * The reporter list is passed explicitly and always includes the framework's
 * own `html` and `allure-playwright` reporters, because a CLI `--reporter`
 * replaces the config list rather than adding to it. Allure therefore keeps
 * working exactly as before, with the live NDJSON reporter added alongside.
 */
export function buildCommand(input: {
  runId: string;
  suite: SuiteDefinition;
  environment: EnvironmentDefinition;
  project: string;
  options: ExecutionOptions;
  grep?: string | null;
  locations?: string[];
  availableScripts: Record<string, string>;
}): BuiltCommand {
  const { runId, suite, environment, project, options } = input;

  const script = input.availableScripts[suite.npmScript] ? suite.npmScript : 'test';
  const eventsFile = path.join(paths.runEvents, `${runId}.ndjson`);

  const liveReporter = path.relative(paths.frameworkRoot, paths.liveReporter).replace(/\\/g, '/');
  const reporters = ['html', 'allure-playwright', `./${liveReporter}`];

  const flags: string[] = [`--reporter=${reporters.join(',')}`];

  if (project) flags.push(`--project=${project}`);

  // A suite's own tag filter already lives inside its npm script; only add a
  // grep here for Custom runs or an explicit override.
  const extraGrep = input.grep?.trim();
  if (extraGrep) flags.push(`--grep=${extraGrep}`);

  if (options.trace) flags.push('--trace=on');
  if (options.retryFailed) flags.push('--retries=2');
  flags.push(options.parallel ? '--workers=4' : '--workers=1');
  if (options.headed) flags.push('--headed');

  // Explicit locations (rerun-failed, single test) are positional filters.
  const positional = (input.locations ?? []).filter(Boolean);

  const args = ['run', script, '--', ...flags, ...positional];

  const env: Record<string, string> = {
    CC_RUN_ID: runId,
    CC_LIVE_EVENTS: eventsFile,
    CC_ENV: environment.id,
    CC_BASE_URL: environment.baseURL,
    CC_TRACE: options.trace ? 'on' : 'on-first-retry',
    CC_VIDEO: options.video ? 'on' : 'off',
    CC_SCREENSHOT: options.screenshots ? 'on' : 'off',
    CC_HEADLESS: options.headed ? 'false' : 'true',
    // Never let the HTML reporter hijack the machine by opening a browser.
    PW_TEST_HTML_REPORT_OPEN: 'never',
    FORCE_COLOR: '0',
    ...environment.env,
  };

  return {
    cmd: NPM_CMD,
    args,
    display: `npm run ${script} -- ${[...flags, ...positional].join(' ')}`,
    env,
    eventsFile,
  };
}

export interface LiveEvent {
  type: string;
  seq: number;
  ts: number;
  [k: string]: unknown;
}

/**
 * Runs the command and re-emits the reporter's NDJSON events as they are
 * written. Tailing a file rather than a socket means a backend restart cannot
 * take down an in-flight Playwright execution.
 */
export class PlaywrightProcess extends EventEmitter {
  private child: ChildProcess | null = null;
  private offset = 0;
  private buffer = '';
  private poller: NodeJS.Timeout | null = null;
  private cancelled = false;
  readonly logs: string[] = [];

  constructor(private readonly command: BuiltCommand) {
    super();
  }

  start(): void {
    try {
      fs.mkdirSync(path.dirname(this.command.eventsFile), { recursive: true });
      fs.writeFileSync(this.command.eventsFile, '');
    } catch {
      /* the reporter recreates it; a failure here is not fatal */
    }

    this.child = spawnCommand(this.command.cmd, this.command.args, {
      cwd: paths.frameworkRoot,
      env: { ...process.env, ...this.command.env },
    });

    this.child.on('error', (err) => {
      this.stopPolling();
      this.emit('failed', {
        message: `Could not start Playwright: ${err.message}`,
        hint: browserLaunchHint(err.message),
      });
    });

    this.child.stdout?.on('data', (d) => this.log(d.toString()));
    this.child.stderr?.on('data', (d) => this.log(d.toString()));

    this.child.on('close', (code) => {
      // Drain anything the reporter wrote between the last poll and exit.
      this.drain();
      this.stopPolling();
      this.emit('close', { code: code ?? -1, cancelled: this.cancelled });
    });

    this.poller = setInterval(() => this.drain(), 250);
  }

  private log(chunk: string): void {
    this.logs.push(chunk);
    if (this.logs.length > 800) this.logs.splice(0, this.logs.length - 800);
    this.emit('log', chunk);
  }

  private drain(): void {
    let fd: number | null = null;
    try {
      const stat = fs.statSync(this.command.eventsFile);
      if (stat.size <= this.offset) return;
      fd = fs.openSync(this.command.eventsFile, 'r');
      const len = stat.size - this.offset;
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, this.offset);
      this.offset = stat.size;
      this.buffer += buf.toString('utf8');
      const lines = this.buffer.split('\n');
      this.buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          this.emit('event', JSON.parse(line) as LiveEvent);
        } catch {
          /* a partially flushed line reappears complete on the next poll */
        }
      }
    } catch {
      /* file not created yet */
    } finally {
      if (fd !== null) fs.closeSync(fd);
    }
  }

  private stopPolling(): void {
    if (this.poller) clearInterval(this.poller);
    this.poller = null;
  }

  cancel(): void {
    this.cancelled = true;
    if (!this.child) return;
    if (process.platform === 'win32' && this.child.pid) {
      // npm spawns Playwright as a grandchild; only a tree kill stops both.
      spawn('taskkill', ['/pid', String(this.child.pid), '/f', '/t'], { windowsHide: true });
    } else {
      this.child.kill('SIGTERM');
    }
  }

  get output(): string {
    return this.logs.join('');
  }
}

/** Turns common launch failures into something a QA engineer can act on. */
export function browserLaunchHint(message: string): string | null {
  const m = message.toLowerCase();
  if (m.includes('executable doesn\'t exist') || m.includes('please run the following command')) {
    return 'Playwright browsers are not installed. Run: npx playwright install';
  }
  if (m.includes('chrome') && m.includes('not found')) {
    return 'The "Google Chrome" project uses channel: "chrome". Install Google Chrome, or run: npx playwright install chrome';
  }
  if (m.includes('enoent')) {
    return 'npm could not be found on PATH for the backend process.';
  }
  if (m.includes('target page, context or browser has been closed')) {
    return 'The browser closed mid-run — often a crash or an external kill of the browser process.';
  }
  return null;
}

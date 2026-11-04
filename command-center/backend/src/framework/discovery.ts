import fs from 'node:fs';
import path from 'node:path';
import { NPX_CMD, paths } from '../config.js';
import { spawnCommand } from '../execution/spawn.js';
import type { DiscoveredTest, EnvironmentDefinition, SuiteDefinition } from '../types.js';

/**
 * Everything on this page is *discovered* from the existing framework, never
 * hardcoded. Test counts come from `playwright test --list --reporter=json`;
 * browsers come from the projects actually declared in playwright.config.ts;
 * npm scripts come from the real package.json.
 */

interface ListJson {
  config?: { projects?: { name: string }[]; version?: string; rootDir?: string };
  suites?: ListSuite[];
  errors?: { message?: string }[];
}
interface ListSuite {
  title: string;
  file: string;
  suites?: ListSuite[];
  specs?: ListSpec[];
}
interface ListSpec {
  title: string;
  file: string;
  line: number;
  column: number;
  tags?: string[];
  tests?: { projectName: string; tags?: string[]; annotations?: unknown[] }[];
}

function runPlaywright(args: string[], timeoutMs = 90_000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawnCommand(NPX_CMD, ['playwright', ...args], {
      cwd: paths.frameworkRoot,
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: -1, stdout, stderr: stderr + '\nDiscovery timed out.' });
    }, timeoutMs);
    child.stdout?.on('data', (d) => (stdout += d.toString()));
    child.stderr?.on('data', (d) => (stderr += d.toString()));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr + '\n' + e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** Playwright prints a JSON document; strip any leading non-JSON noise. */
function extractJson(raw: string): unknown | null {
  const start = raw.indexOf('{');
  if (start < 0) return null;
  try {
    return JSON.parse(raw.slice(start));
  } catch {
    return null;
  }
}

/**
 * Playwright's JSON list reports `spec.file` relative to the config's rootDir
 * (here, `tests/`), while the live reporter reports paths relative to the
 * project root. Both are normalised to project-root-relative POSIX paths so a
 * test has one identity everywhere: discovery, execution, storage and the
 * `file:line` filters used by rerun-failed and single-test runs.
 */
function toProjectRelative(specFile: string, rootDir: string | undefined): string {
  const raw = specFile.replace(/\\/g, '/');
  if (!rootDir) return raw;
  const abs = path.isAbsolute(raw) ? raw : path.resolve(rootDir, raw);
  return path.relative(paths.frameworkRoot, abs).replace(/\\/g, '/');
}

function flatten(
  suites: ListSuite[] | undefined,
  rootDir: string | undefined,
  trail: string[] = [],
): DiscoveredTest[] {
  const out: DiscoveredTest[] = [];
  for (const s of suites ?? []) {
    // Playwright nests file-level suites inside describe-level suites; the file
    // suite's title is the path, which we do not want in the test's title path.
    const isFileSuite = s.title === s.file;
    const nextTrail = isFileSuite || !s.title ? trail : [...trail, s.title];
    for (const spec of s.specs ?? []) {
      const projects = spec.tests?.length ? spec.tests : [{ projectName: '', tags: [] }];
      // Playwright's JSON list reports tags without their leading '@', while
      // the source and the CLI --grep both use it. Normalise to the '@' form so
      // one spelling flows through discovery, suite matching and the UI.
      const tags = [...new Set([...(spec.tags ?? []), ...(projects[0]?.tags ?? [])])].map((t) =>
        t.startsWith('@') ? t : `@${t}`,
      );
      const titlePath = [...nextTrail, spec.title];
      const file = toProjectRelative(spec.file, rootDir);
      out.push({
        key: `${file}::${titlePath.join(' > ')}`,
        title: spec.title,
        titlePath,
        file,
        line: spec.line,
        project: projects[0]?.projectName ?? '',
        tags,
      });
    }
    out.push(...flatten(s.suites, rootDir, nextTrail));
  }
  return out;
}

export interface FrameworkSnapshot {
  ok: boolean;
  error: string | null;
  playwrightVersion: string | null;
  projects: string[];
  tests: DiscoveredTest[];
  tags: { tag: string; count: number }[];
  files: { file: string; tests: number }[];
  npmScripts: Record<string, string>;
  reporters: string[];
  configPath: string;
  frameworkRoot: string;
}

let cache: { at: number; snapshot: FrameworkSnapshot } | null = null;
const CACHE_MS = 15_000;

export async function discoverFramework(force = false): Promise<FrameworkSnapshot> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.snapshot;

  const npmScripts = readNpmScripts();
  const reporters = readReporters();
  const base: FrameworkSnapshot = {
    ok: false,
    error: null,
    playwrightVersion: null,
    projects: [],
    tests: [],
    tags: [],
    files: [],
    npmScripts,
    reporters,
    configPath: paths.playwrightConfig,
    frameworkRoot: paths.frameworkRoot,
  };

  const { code, stdout, stderr } = await runPlaywright(['test', '--list', '--reporter=json']);
  const json = extractJson(stdout) as ListJson | null;

  if (!json) {
    const snapshot: FrameworkSnapshot = {
      ...base,
      error:
        code === -1
          ? `Could not run Playwright in ${paths.frameworkRoot}. ${stderr.trim().slice(0, 600)}`
          : `Playwright test discovery failed.\n${(stderr || stdout).trim().slice(0, 600)}`,
    };
    cache = { at: Date.now(), snapshot };
    return snapshot;
  }

  const tests = flatten(json.suites, json.config?.rootDir);
  const tagCounts = new Map<string, number>();
  const fileCounts = new Map<string, number>();
  for (const t of tests) {
    for (const tag of t.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    fileCounts.set(t.file, (fileCounts.get(t.file) ?? 0) + 1);
  }

  const snapshot: FrameworkSnapshot = {
    ...base,
    ok: true,
    error: json.errors?.length ? json.errors.map((e) => e.message).join('\n').slice(0, 600) : null,
    playwrightVersion: json.config?.version ?? null,
    projects: (json.config?.projects ?? []).map((p) => p.name).filter(Boolean),
    tests,
    tags: [...tagCounts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)),
    files: [...fileCounts.entries()]
      .map(([file, count]) => ({ file, tests: count }))
      .sort((a, b) => a.file.localeCompare(b.file)),
  };
  cache = { at: Date.now(), snapshot };
  return snapshot;
}

export function readNpmScripts(): Record<string, string> {
  try {
    const pkg = JSON.parse(fs.readFileSync(paths.packageJson, 'utf8'));
    return pkg.scripts ?? {};
  } catch {
    return {};
  }
}

/** Best-effort read of the reporter names declared in playwright.config.ts. */
function readReporters(): string[] {
  try {
    const src = fs.readFileSync(paths.playwrightConfig, 'utf8');
    const block = src.match(/reporter\s*:\s*\[([\s\S]*?)\]\s*,\s*\n\s*\/\*/);
    const region = block?.[1] ?? src;
    const names = [...region.matchAll(/'([a-z0-9@/\-.]+)'/gi)].map((m) => m[1]);
    return [...new Set(names)].filter((n) => !n.startsWith('http'));
  } catch {
    return [];
  }
}

export function loadSuites(): SuiteDefinition[] {
  const raw = JSON.parse(fs.readFileSync(paths.suitesConfig, 'utf8'));
  return raw.suites as SuiteDefinition[];
}

export function loadEnvironments(): { default: string; environments: EnvironmentDefinition[] } {
  const raw = JSON.parse(fs.readFileSync(paths.environmentsConfig, 'utf8'));
  return { default: raw.default, environments: raw.environments as EnvironmentDefinition[] };
}

export function testsForSuite(snapshot: FrameworkSnapshot, suite: SuiteDefinition): DiscoveredTest[] {
  if (!suite.grep) return snapshot.tests;
  const re = new RegExp(suite.grep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return snapshot.tests.filter((t) => t.tags.some((tag) => re.test(tag)));
}

/** Which suite a given test belongs to, for labelling results. Most specific wins. */
export function suiteForTags(tags: string[], suites: SuiteDefinition[]): string {
  for (const s of suites) {
    if (s.grep && tags.includes(s.grep)) return s.name;
  }
  return 'Untagged';
}

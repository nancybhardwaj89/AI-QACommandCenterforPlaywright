/**
 * AI QA Command Center — live execution reporter.
 *
 * Appends one JSON object per line (NDJSON) to the file named by
 * CC_LIVE_EVENTS. The Command Center backend tails that file and relays events
 * to the dashboard over WebSocket.
 *
 * Deliberately a plain CommonJS file: Playwright loads it directly, so the
 * Command Center never needs a build step to run the existing framework, and
 * the existing `html` and `allure-playwright` reporters keep running alongside
 * it untouched.
 *
 * This reporter is read-only with respect to the test run. It never fails a
 * run: every write is wrapped so a reporting problem can never mask or create
 * a test result.
 */
const fs = require('fs');
const path = require('path');

const BACKSLASH = /\\/g;
const ANSI = /\u001b\[[0-9;]*m/g;

function toPosix(p) {
  return String(p).replace(BACKSLASH, '/');
}

function relFile(test) {
  try {
    return toPosix(path.relative(process.cwd(), test.location.file));
  } catch {
    return test.location && test.location.file ? test.location.file : 'unknown';
  }
}

/** Stable identity for a test across runs: file + full title, project-agnostic. */
function testKey(test) {
  // titlePath()[0] is the project name; drop it so the key survives a project change.
  const titles = test.titlePath().filter(Boolean).slice(1);
  return relFile(test) + '::' + titles.join(' > ');
}

function stripAnsi(s) {
  return String(s == null ? '' : s).replace(ANSI, '');
}

function serializeError(err) {
  if (!err) return null;
  return {
    message: stripAnsi(err.message || ''),
    stack: stripAnsi(err.stack || ''),
    snippet: stripAnsi(err.snippet || ''),
    value: err.value !== undefined ? String(err.value) : undefined,
  };
}

function serializeAttachments(result) {
  return (result.attachments || [])
    .filter((a) => a && a.path)
    .map((a) => ({
      name: a.name,
      contentType: a.contentType,
      path: toPosix(path.relative(process.cwd(), a.path)),
    }));
}

function serializeSteps(result) {
  const walk = (steps, level) =>
    (steps || []).flatMap((s) => {
      // Deeply nested API steps add noise without adding diagnostic value.
      if (s.category === 'pw:api' && level > 2) return [];
      const self = {
        title: s.title,
        category: s.category,
        duration: s.duration,
        error: s.error ? stripAnsi(s.error.message || '') : null,
        level,
      };
      return [self].concat(walk(s.steps, level + 1));
    });
  return walk(result.steps, 0).slice(0, 120);
}

class LiveReporter {
  constructor(options = {}) {
    this.file = process.env.CC_LIVE_EVENTS || options.outputFile || null;
    this.runId = process.env.CC_RUN_ID || null;
    this.startedAt = Date.now();
    this.seq = 0;
    if (this.file) {
      try {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        fs.writeFileSync(this.file, '');
      } catch (e) {
        this.file = null;
        process.stderr.write('[command-center] live reporter disabled: ' + e.message + '\n');
      }
    }
  }

  emit(event) {
    if (!this.file) return;
    try {
      const payload = Object.assign({ seq: this.seq++, ts: Date.now(), runId: this.runId }, event);
      fs.appendFileSync(this.file, JSON.stringify(payload) + '\n');
    } catch {
      /* never let reporting break a test run */
    }
  }

  onBegin(config, suite) {
    const tests = suite.allTests();
    this.emit({
      type: 'begin',
      total: tests.length,
      workers: config.workers,
      projects: (config.projects || []).map((p) => p.name),
      tests: tests.map((t) => ({
        key: testKey(t),
        title: t.title,
        titlePath: t.titlePath().filter(Boolean).slice(1),
        file: relFile(t),
        line: t.location.line,
        column: t.location.column,
        project: t.parent.project() ? t.parent.project().name : '',
        tags: t.tags || [],
      })),
    });
  }

  onTestBegin(test, result) {
    this.emit({
      type: 'testBegin',
      key: testKey(test),
      title: test.title,
      titlePath: test.titlePath().filter(Boolean).slice(1),
      file: relFile(test),
      line: test.location.line,
      project: test.parent.project() ? test.parent.project().name : '',
      tags: test.tags || [],
      retry: result.retry,
    });
  }

  onTestEnd(test, result) {
    this.emit({
      type: 'testEnd',
      key: testKey(test),
      title: test.title,
      titlePath: test.titlePath().filter(Boolean).slice(1),
      file: relFile(test),
      line: test.location.line,
      project: test.parent.project() ? test.parent.project().name : '',
      tags: test.tags || [],
      status: result.status,
      expectedStatus: test.expectedStatus,
      outcome: test.outcome(),
      duration: result.duration,
      retry: result.retry,
      maxRetries: test.retries,
      error: serializeError(result.error),
      errors: (result.errors || []).map(serializeError),
      attachments: serializeAttachments(result),
      steps: serializeSteps(result),
      stdout: (result.stdout || []).map(String).join('').slice(-4000),
      stderr: (result.stderr || []).map(String).join('').slice(-4000),
      annotations: test.annotations || [],
    });
  }

  onError(error) {
    this.emit({ type: 'runError', error: serializeError(error) });
  }

  onEnd(result) {
    this.emit({
      type: 'end',
      status: result.status,
      duration: Date.now() - this.startedAt,
    });
  }

  printsToStdio() {
    return false;
  }
}

module.exports = LiveReporter;

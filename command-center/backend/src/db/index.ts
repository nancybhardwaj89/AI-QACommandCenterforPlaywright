import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

/**
 * Thin wrapper over node:sqlite (built into Node 22+, no native build step on
 * Windows). The surface is deliberately small — `run`, `all`, `get`, `tx` — so
 * swapping in better-sqlite3 or a hosted database later touches only this file.
 */
export interface Db {
  run(sql: string, ...params: unknown[]): void;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[];
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined;
  tx<T>(fn: () => T): T;
  exec(sql: string): void;
}

let db: DatabaseSync | null = null;

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS runs (
     id TEXT PRIMARY KEY,
     suite_id TEXT NOT NULL,
     suite_name TEXT NOT NULL,
     environment TEXT NOT NULL,
     base_url TEXT NOT NULL DEFAULT '',
     project TEXT NOT NULL,
     status TEXT NOT NULL,
     command TEXT NOT NULL DEFAULT '',
     total INTEGER NOT NULL DEFAULT 0,
     passed INTEGER NOT NULL DEFAULT 0,
     failed INTEGER NOT NULL DEFAULT 0,
     skipped INTEGER NOT NULL DEFAULT 0,
     flaky INTEGER NOT NULL DEFAULT 0,
     duration_ms INTEGER NOT NULL DEFAULT 0,
     started_at INTEGER NOT NULL,
     completed_at INTEGER,
     options TEXT NOT NULL DEFAULT '{}',
     allure_report_path TEXT,
     rerun_of_run_id TEXT,
     is_demo INTEGER NOT NULL DEFAULT 0,
     error_message TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS test_results (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
     test_key TEXT NOT NULL,
     title TEXT NOT NULL,
     title_path TEXT NOT NULL DEFAULT '',
     file TEXT NOT NULL,
     line INTEGER NOT NULL DEFAULT 0,
     project TEXT NOT NULL DEFAULT '',
     tags TEXT NOT NULL DEFAULT '[]',
     suite TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL,
     expected_status TEXT NOT NULL DEFAULT 'passed',
     outcome TEXT NOT NULL DEFAULT '',
     duration INTEGER NOT NULL DEFAULT 0,
     retry INTEGER NOT NULL DEFAULT 0,
     error_message TEXT,
     error_stack TEXT,
     steps TEXT NOT NULL DEFAULT '[]',
     attachments TEXT NOT NULL DEFAULT '[]',
     stdout TEXT,
     stderr TEXT,
     started_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS ai_analyses (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT NOT NULL,
     run_id TEXT,
     test_result_id INTEGER,
     test_key TEXT,
     provider TEXT NOT NULL,
     model TEXT NOT NULL,
     payload TEXT NOT NULL,
     grounding TEXT NOT NULL DEFAULT '{}',
     created_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_results_run ON test_results(run_id)`,
  `CREATE INDEX IF NOT EXISTS idx_results_key ON test_results(test_key)`,
  `CREATE INDEX IF NOT EXISTS idx_results_status ON test_results(status)`,
  `CREATE INDEX IF NOT EXISTS idx_runs_started ON runs(started_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_run ON ai_analyses(run_id)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_test ON ai_analyses(test_result_id)`,
];

export function getDb(): Db {
  if (!db) {
    db = new DatabaseSync(config.databaseUrl);
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');
    for (const m of MIGRATIONS) db.exec(m);
  }
  const handle = db;
  return {
    run(sql, ...params) {
      handle.prepare(sql).run(...(params as never[]));
    },
    all<T>(sql: string, ...params: unknown[]) {
      return handle.prepare(sql).all(...(params as never[])) as T[];
    },
    get<T>(sql: string, ...params: unknown[]) {
      return handle.prepare(sql).get(...(params as never[])) as T | undefined;
    },
    tx<T>(fn: () => T): T {
      handle.exec('BEGIN');
      try {
        const out = fn();
        handle.exec('COMMIT');
        return out;
      } catch (e) {
        handle.exec('ROLLBACK');
        throw e;
      }
    },
    exec(sql) {
      handle.exec(sql);
    },
  };
}

export function closeDb(): void {
  db?.close();
  db = null;
}

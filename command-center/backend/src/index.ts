import http from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import { config, paths } from './config.js';
import { api } from './routes/index.js';
import { getDb } from './db/index.js';
import { executionManager } from './execution/manager.js';
import { discoverFramework } from './framework/discovery.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, frameworkRoot: paths.frameworkRoot, uptimeSec: Math.round(process.uptime()) });
});

app.use('/api', api);

/**
 * The generated Allure report is served as static files under /allure, so the
 * dashboard can link straight into the real Allure UI. The Command Center never
 * reimplements Allure's reporting screens.
 */
app.use(
  '/allure',
  express.static(paths.allureReport, {
    fallthrough: true,
    index: 'index.html',
    setHeaders: (res) => res.setHeader('Cache-Control', 'no-store'),
  }),
);

app.use('/allure', (_req, res) => {
  res.status(404).type('html').send(
    `<!doctype html><meta charset="utf-8"><title>Allure report not generated</title>
     <style>body{font:14px system-ui;margin:3rem auto;max-width:36rem;color:#1f2937}</style>
     <h1>No Allure report yet</h1>
     <p>Run a test execution from the Command Center, or generate one manually:</p>
     <pre>npm run allure:generate</pre>
     <p>The report is read from <code>${paths.allureReport}</code>.</p>`,
  );
});

// Centralised error handling: every failure reaches the client as JSON with a
// usable message rather than an HTML stack trace.
app.use((err: Error & { statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.statusCode ?? 500;
  if (status >= 500) console.error('[command-center]', err);
  res.status(status).json({ error: err.message || 'Unexpected server error.' });
});

const server = http.createServer(app);

/* -------------------------------------------------------------------------- */
/* WebSocket: live execution                                                   */
/* -------------------------------------------------------------------------- */

const wss = new WebSocketServer({ server, path: '/ws' });
const clients = new Set<WebSocket>();

function broadcast(message: unknown): void {
  const payload = JSON.stringify(message);
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) client.send(payload);
  }
}

wss.on('connection', (socket) => {
  clients.add(socket);
  // A client that connects mid-run immediately receives current state.
  socket.send(JSON.stringify({ type: 'hello', runs: executionManager.listActive() }));
  socket.on('close', () => clients.delete(socket));
  socket.on('error', () => clients.delete(socket));
});

executionManager.on('state', (state) => broadcast({ type: 'run:state', state }));
executionManager.on('log', (payload) => broadcast({ type: 'run:log', ...payload }));
executionManager.on('finished', (payload) => broadcast({ type: 'run:finished', ...payload }));

/* -------------------------------------------------------------------------- */
/* Startup                                                                     */
/* -------------------------------------------------------------------------- */

async function start(): Promise<void> {
  try {
    getDb();
  } catch (e) {
    console.error(`[command-center] Database could not be opened at ${config.databaseUrl}:`, e);
    console.error('[command-center] History, trends and AI analysis will be unavailable.');
  }

  server.listen(config.port, () => {
    console.log(`\n  AI QA Command Center — backend`);
    console.log(`  API        http://localhost:${config.port}/api`);
    console.log(`  WebSocket  ws://localhost:${config.port}/ws`);
    console.log(`  Allure     http://localhost:${config.port}/allure`);
    console.log(`  Framework  ${paths.frameworkRoot}\n`);
  });

  // Warm the discovery cache so the first dashboard load is instant, and
  // surface a misconfigured framework in the server log immediately.
  const snapshot = await discoverFramework(true);
  if (!snapshot.ok) {
    console.warn(`[command-center] Playwright discovery failed:\n${snapshot.error}`);
  } else {
    console.log(
      `[command-center] Discovered ${snapshot.tests.length} tests, ` +
        `projects: ${snapshot.projects.join(', ') || '(none)'}, ` +
        `tags: ${snapshot.tags.map((t) => t.tag).join(' ') || '(none)'}`,
    );
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log('\n[command-center] shutting down');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

void start();

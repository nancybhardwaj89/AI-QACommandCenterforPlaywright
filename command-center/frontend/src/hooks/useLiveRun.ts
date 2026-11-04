import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveRunState } from '../types';
import { api } from '../services/api';

type Msg =
  | { type: 'hello'; runs: LiveRunState[] }
  | { type: 'run:state'; state: LiveRunState }
  | { type: 'run:log'; runId: string; chunk: string }
  | { type: 'run:finished'; runId: string; status: string };

export type ConnectionState = 'connecting' | 'open' | 'closed';

/**
 * Single shared WebSocket for live execution.
 *
 * The socket is the fast path; an HTTP poll runs alongside it as a fallback so
 * the dashboard still tracks a run if the socket is blocked by a proxy or
 * dropped. Reconnection backs off rather than hammering a dead backend.
 */
export function useLiveRuns() {
  const [runs, setRuns] = useState<Record<string, LiveRunState>>({});
  const [logs, setLogs] = useState<Record<string, string>>({});
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const socketRef = useRef<WebSocket | null>(null);
  const attemptRef = useRef(0);
  const closedByUs = useRef(false);

  const upsert = useCallback((state: LiveRunState) => {
    setRuns((prev) => ({ ...prev, [state.runId]: state }));
  }, []);

  useEffect(() => {
    let reconnectTimer: number | undefined;

    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const socket = new WebSocket(`${proto}://${location.host}/ws`);
      socketRef.current = socket;
      setConnection('connecting');

      socket.onopen = () => {
        attemptRef.current = 0;
        setConnection('open');
      };

      socket.onmessage = (ev) => {
        let msg: Msg;
        try {
          msg = JSON.parse(ev.data as string) as Msg;
        } catch {
          return;
        }
        if (msg.type === 'hello') {
          setRuns(Object.fromEntries(msg.runs.map((r) => [r.runId, r])));
        } else if (msg.type === 'run:state') {
          upsert(msg.state);
        } else if (msg.type === 'run:log') {
          setLogs((prev) => {
            const next = (prev[msg.runId] ?? '') + msg.chunk;
            return { ...prev, [msg.runId]: next.slice(-60_000) };
          });
        }
      };

      socket.onclose = () => {
        setConnection('closed');
        if (closedByUs.current) return;
        attemptRef.current = Math.min(attemptRef.current + 1, 6);
        reconnectTimer = window.setTimeout(connect, 500 * 2 ** (attemptRef.current - 1));
      };

      socket.onerror = () => socket.close();
    };

    connect();
    return () => {
      closedByUs.current = true;
      window.clearTimeout(reconnectTimer);
      socketRef.current?.close();
    };
  }, [upsert]);

  // HTTP fallback: keeps state fresh when the socket is unavailable.
  useEffect(() => {
    if (connection === 'open') return;
    const id = window.setInterval(async () => {
      try {
        const { runs: active } = await api.activeRuns();
        if (active.length) setRuns(Object.fromEntries(active.map((r) => [r.runId, r])));
      } catch {
        /* backend down; the banner already says so */
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [connection]);

  const activeRun =
    Object.values(runs)
      .filter((r) => r.status === 'running')
      .sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;

  const latestRun =
    Object.values(runs).sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;

  return { runs, logs, activeRun, latestRun, connection, upsert };
}

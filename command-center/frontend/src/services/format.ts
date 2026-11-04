/** Formatting helpers shared across pages, so numbers read identically everywhere. */

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}.${Math.floor((ms % 1000) / 100)}s`;
}

export function formatDateTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

export function formatTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function formatRelative(ts: number | null | undefined): string {
  if (!ts) return 'never';
  const diff = Date.now() - ts;
  const min = Math.round(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.round(hr / 24);
  return d === 1 ? 'yesterday' : `${d}d ago`;
}

export function formatPct(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${value.toFixed(2)}%`;
}

/** Pass rate excludes skipped tests, matching how Playwright grades a run. */
export function passRate(passed: number, total: number, skipped = 0): number {
  const denom = total - skipped;
  return denom <= 0 ? 0 : (passed / denom) * 100;
}

export function shortFile(file: string): string {
  return file.split('/').pop() ?? file;
}

export function truncate(s: string | null | undefined, n = 160): string {
  if (!s) return '';
  const oneLine = s.split('\n')[0];
  return oneLine.length > n ? `${oneLine.slice(0, n)}…` : oneLine;
}

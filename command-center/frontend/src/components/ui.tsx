import type { ReactNode } from 'react';
import {
  AlertTriangle, CheckCircle2, CircleDashed, Info, Loader2, MinusCircle, XCircle,
} from 'lucide-react';

/* -------------------------------------------------------------------------- */
/* Primitives                                                                  */
/* -------------------------------------------------------------------------- */

export function Card({
  children, className = '', padded = true,
}: { children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <div
      className={`rounded-lg border border-line bg-white dark:border-neutral-800 dark:bg-neutral-900 ${
        padded ? 'p-5' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionHeading({
  title, description, action,
}: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
        {description && (
          <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  children, onClick, variant = 'secondary', disabled, pending, size = 'md', type = 'button',
  title, className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  pending?: boolean;
  size?: 'sm' | 'md';
  type?: 'button' | 'submit';
  title?: string;
  className?: string;
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';
  const sizes = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-[13px]';
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700',
    secondary:
      'border border-line bg-white text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800',
    ghost:
      'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
    danger: 'bg-fail text-white hover:brightness-110',
  };
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled || pending}
      className={`${base} ${sizes} ${variants[variant]} ${className}`}
    >
      {pending && <Loader2 size={14} className="animate-spin" />}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Status                                                                      */
/* -------------------------------------------------------------------------- */

export type BadgeTone = 'pass' | 'fail' | 'warn' | 'skip' | 'info' | 'running';

const TONES: Record<BadgeTone, string> = {
  pass: 'bg-pass-soft text-pass dark:bg-emerald-950 dark:text-emerald-300',
  fail: 'bg-fail-soft text-fail dark:bg-red-950 dark:text-red-300',
  warn: 'bg-warn-soft text-warn dark:bg-amber-950 dark:text-amber-300',
  skip: 'bg-skip-soft text-skip dark:bg-neutral-800 dark:text-neutral-400',
  info: 'bg-brand-50 text-brand-700 dark:bg-blue-950 dark:text-blue-300',
  running: 'bg-brand-50 text-brand-700 dark:bg-blue-950 dark:text-blue-300',
};

export function Badge({
  children, tone = 'info', className = '',
}: { children: ReactNode; tone?: BadgeTone; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function toneForStatus(status: string | undefined): BadgeTone {
  switch (status) {
    case 'passed': return 'pass';
    case 'failed':
    case 'timedOut':
    case 'error': return 'fail';
    case 'skipped': return 'skip';
    case 'running': return 'running';
    case 'cancelled': return 'warn';
    default: return 'skip';
  }
}

export function StatusIcon({ status, size = 14 }: { status: string; size?: number }) {
  switch (status) {
    case 'passed':
      return <CheckCircle2 size={size} className="text-pass" aria-hidden />;
    case 'failed':
    case 'timedOut':
    case 'error':
      return <XCircle size={size} className="text-fail" aria-hidden />;
    case 'skipped':
      return <MinusCircle size={size} className="text-skip" aria-hidden />;
    case 'running':
      return <Loader2 size={size} className="animate-spin text-brand-600" aria-hidden />;
    case 'cancelled':
      return <AlertTriangle size={size} className="text-warn" aria-hidden />;
    default:
      return <CircleDashed size={size} className="text-neutral-400" aria-hidden />;
  }
}

export function StatusBadge({ status }: { status: string }) {
  const label =
    status === 'timedOut' ? 'Timed out' : status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <Badge tone={toneForStatus(status)}>
      <StatusIcon status={status} size={12} />
      {label}
    </Badge>
  );
}

/** Marks anything derived from seeded sample data, never from a real run. */
export function DemoBadge({ className = '' }: { className?: string }) {
  return (
    <Badge tone="warn" className={className} >
      <Info size={11} /> Demo Data
    </Badge>
  );
}

/* -------------------------------------------------------------------------- */
/* Layout states                                                               */
/* -------------------------------------------------------------------------- */

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-neutral-500 dark:text-neutral-400">
      <Loader2 size={16} className="animate-spin" />
      {label}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2 py-2" aria-hidden>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-9 rounded bg-neutral-100 cc-pulse dark:bg-neutral-800" />
      ))}
    </div>
  );
}

export function ErrorState({
  message, onRetry, title = 'Something went wrong',
}: { message: string; onRetry?: () => void; title?: string }) {
  return (
    <div className="rounded-lg border border-fail/30 bg-fail-soft p-5 dark:border-red-900 dark:bg-red-950/40">
      <div className="flex items-start gap-2.5">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-fail" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fail dark:text-red-300">{title}</p>
          <p className="mt-1 text-[13px] whitespace-pre-wrap break-words text-neutral-700 dark:text-neutral-300">
            {message}
          </p>
          {onRetry && (
            <div className="mt-3">
              <Button size="sm" onClick={onRetry}>Retry</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon, title, description, action,
}: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line px-6 py-12 text-center dark:border-neutral-800">
      {icon && <div className="mb-3 text-neutral-400 dark:text-neutral-600">{icon}</div>}
      <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{title}</p>
      {description && (
        <p className="mt-1.5 max-w-md text-[13px] text-neutral-500 dark:text-neutral-400">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function InfoNote({ children, tone = 'info' }: { children: ReactNode; tone?: BadgeTone }) {
  const styles: Record<string, string> = {
    info: 'border-brand-500/25 bg-brand-50 text-brand-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200',
    warn: 'border-warn/30 bg-warn-soft text-warn dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
    fail: 'border-fail/30 bg-fail-soft text-fail dark:border-red-900 dark:bg-red-950/40 dark:text-red-200',
    pass: 'border-pass/30 bg-pass-soft text-pass dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
    skip: 'border-line bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300',
    running: 'border-brand-500/25 bg-brand-50 text-brand-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200',
  };
  return (
    <div className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-[13px] ${styles[tone]}`}>
      <Info size={14} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Data display                                                                */
/* -------------------------------------------------------------------------- */

export function Stat({
  label, value, sub, tone,
}: { label: string; value: ReactNode; sub?: ReactNode; tone?: BadgeTone }) {
  const color =
    tone === 'pass' ? 'text-pass'
    : tone === 'fail' ? 'text-fail'
    : tone === 'warn' ? 'text-warn'
    : 'text-neutral-900 dark:text-neutral-100';
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
        {label}
      </p>
      <p className={`tnum mt-1 text-2xl font-semibold ${color}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[12px] text-neutral-500 dark:text-neutral-400">{sub}</p>}
    </div>
  );
}

export function ProgressBar({
  value, total, tone = 'info', showLabel = true,
}: { value: number; total: number; tone?: BadgeTone; showLabel?: boolean }) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  const fill =
    tone === 'fail' ? 'bg-fail' : tone === 'pass' ? 'bg-pass' : 'bg-brand-600';
  return (
    <div className="flex items-center gap-3">
      <div
        className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={`h-full rounded-full transition-[width] duration-300 ${fill}`} style={{ width: `${pct}%` }} />
      </div>
      {showLabel && <span className="tnum w-11 text-right text-xs font-medium text-neutral-600 dark:text-neutral-400">{pct}%</span>}
    </div>
  );
}

export function Table({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className={`w-full min-w-[640px] border-collapse text-[13px] ${className}`}>{children}</table>
    </div>
  );
}

export function Th({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <th
      className={`border-b border-line px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:border-neutral-800 dark:text-neutral-400 ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <td className={`border-b border-line px-3 py-2.5 align-middle dark:border-neutral-800 ${className}`}>
      {children}
    </td>
  );
}

export function Field({
  label, hint, children,
}: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-medium text-neutral-700 dark:text-neutral-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-neutral-500 dark:text-neutral-400">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-md border border-line bg-white px-2.5 py-2 text-[13px] text-neutral-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100';

export function Checkbox({
  checked, onChange, label, hint, disabled,
}: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 ${disabled ? 'opacity-50' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-line accent-brand-600"
      />
      <span className="min-w-0">
        <span className="block text-[13px] text-neutral-800 dark:text-neutral-200">{label}</span>
        {hint && <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">{hint}</span>}
      </span>
    </label>
  );
}

/** Compact pass/fail history strip, oldest to newest. */
export function PatternStrip({ pattern }: { pattern: ('P' | 'F' | 'S')[] }) {
  if (!pattern.length) return <span className="text-xs text-neutral-400">no history</span>;
  return (
    <span className="inline-flex items-center gap-0.5" title="Oldest to newest">
      {pattern.map((p, i) => (
        <span
          key={i}
          aria-label={p === 'P' ? 'passed' : p === 'F' ? 'failed' : 'skipped'}
          className={`inline-block h-4 w-2 rounded-[2px] ${
            p === 'P' ? 'bg-pass' : p === 'F' ? 'bg-fail' : 'bg-neutral-300 dark:bg-neutral-700'
          }`}
        />
      ))}
    </span>
  );
}

export function CodeBlock({ children, maxHeight = 260 }: { children: string; maxHeight?: number }) {
  return (
    <pre
      className="mono overflow-auto rounded-md border border-line bg-neutral-50 p-3 text-[12px] leading-relaxed text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300"
      style={{ maxHeight }}
    >
      {children}
    </pre>
  );
}

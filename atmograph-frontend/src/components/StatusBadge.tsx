import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  MinusCircle,
  XCircle,
} from 'lucide-react';

export type SemanticTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface StatusIndicatorProps {
  label: string;
  tone?: SemanticTone;
  compact?: boolean;
}

const TONE_MAP: Record<
  SemanticTone,
  { text: string; bg: string; border: string; Icon: React.FC<{ className?: string }> }
> = {
  success: {
    text: 'text-emerald-800 dark:text-emerald-300',
    bg: 'bg-emerald-50 dark:bg-emerald-950/55',
    border: 'border-emerald-600/35 dark:border-emerald-500/40',
    Icon: CheckCircle2,
  },
  warning: {
    text: 'text-amber-800 dark:text-amber-300',
    bg: 'bg-amber-50 dark:bg-amber-950/55',
    border: 'border-amber-600/35 dark:border-amber-500/40',
    Icon: AlertTriangle,
  },
  danger: {
    text: 'text-red-700 dark:text-red-300',
    bg: 'bg-red-50 dark:bg-red-950/55',
    border: 'border-red-600/35 dark:border-red-500/40',
    Icon: XCircle,
  },
  info: {
    text: 'text-neutral-900 dark:text-neutral-100',
    bg: 'bg-neutral-100 dark:bg-neutral-900',
    border: 'border-black/25 dark:border-white/30',
    Icon: HelpCircle,
  },
  neutral: {
    text: 'text-neutral-700 dark:text-neutral-300',
    bg: 'bg-neutral-100 dark:bg-neutral-900',
    border: 'border-black/15 dark:border-white/20',
    Icon: MinusCircle,
  },
};

export function toneForStatus(status: string): SemanticTone {
  const s = status.trim().toLowerCase();
  if (
    s === 'matched' ||
    s === 'classified' ||
    s === 'supported' ||
    s === 'available' ||
    s === 'healthy' ||
    s === 'reachable' ||
    s === 'online' ||
    s.startsWith('low') ||
    s === 'stabilizing'
  ) {
    return 'success';
  }
  if (
    s === 'ambiguous' ||
    s === 'partial' ||
    s.startsWith('medium') ||
    s === 'moderate' ||
    s === 'monitoring' ||
    s === 'elevated'
  ) {
    return 'warning';
  }
  if (
    s === 'unmatched' ||
    s === 'unsupported' ||
    s === 'unreachable' ||
    s === 'offline' ||
    s.startsWith('high') ||
    s === 'critical' ||
    s === 'active' ||
    s === 'failed'
  ) {
    return 'danger';
  }
  if (s === 'nlp extracted' || s === 'synthetic nlp sample') {
    return 'info';
  }
  return 'neutral';
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  label,
  tone,
  compact = false,
}) => {
  const resolvedTone = tone ?? toneForStatus(label);
  const { text, bg, border, Icon } = TONE_MAP[resolvedTone];

  return (
    <span
      className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-none border font-mono font-medium whitespace-nowrap shrink-0 ${bg} ${border} ${text} ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs'
      }`}
    >
      <Icon className={compact ? 'h-3 w-3 shrink-0' : 'h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0'} />
      <span>{label}</span>
    </span>
  );
};

import React from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: 'blue' | 'cyan' | 'violet' | 'amber' | 'rose' | 'neutral';
}

const ACCENT_LINE: Record<NonNullable<KpiCardProps['accent']>, string> = {
  blue: 'bg-neutral-900 dark:bg-white',
  cyan: 'bg-neutral-700 dark:bg-neutral-300',
  violet: 'bg-neutral-600 dark:bg-neutral-400',
  amber: 'bg-amber-600 dark:bg-amber-400',
  rose: 'bg-red-600 dark:bg-red-500',
  neutral: 'bg-neutral-500 dark:bg-neutral-500',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  sublabel,
  accent = 'blue',
}) => {
  return (
    <div className="glass-panel rounded-none p-5 transition-colors duration-150 hover:border-black/40 dark:hover:border-white/40">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium tracking-wide text-muted-foreground truncate">
          {label}
        </span>
        <span className={`h-1 w-5 ${ACCENT_LINE[accent]}`} aria-hidden="true" />
      </div>
      <div className="mt-3 text-3xl font-medium tracking-tight text-foreground tabular-nums font-display">
        {value}
      </div>
      {sublabel ? (
        <p className="mt-1.5 text-xs text-muted-foreground truncate">{sublabel}</p>
      ) : null}
    </div>
  );
};

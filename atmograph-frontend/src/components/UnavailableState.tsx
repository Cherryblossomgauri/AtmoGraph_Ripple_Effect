import React from 'react';
import { ServerOff, RefreshCw, FlaskConical } from 'lucide-react';

interface UnavailableStateProps {
  title: string;
  description: string;
  endpointHint?: string;
  onRetry?: () => void;
  onEnablePreview?: () => void;
  previewEnabled?: boolean;
}

export const UnavailableState: React.FC<UnavailableStateProps> = ({
  title,
  description,
  endpointHint,
  onRetry,
  onEnablePreview,
  previewEnabled,
}) => {
  return (
    <div className="glass-panel rounded-none p-6 sm:p-8 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-none border border-red-600/35 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-300">
        <ServerOff className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-base font-medium text-foreground font-display">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-xl text-sm text-muted-foreground leading-relaxed">
        {description}
      </p>
      {endpointHint ? (
        <p className="mt-2 text-xs font-mono text-muted-foreground">{endpointHint}</p>
      ) : null}

      {(onRetry || (onEnablePreview && !previewEnabled)) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded-none border border-black/25 bg-transparent px-4 py-2 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry FastAPI Connection</span>
            </button>
          ) : null}
          {onEnablePreview && !previewEnabled ? (
            <button
              type="button"
              onClick={onEnablePreview}
              className="inline-flex items-center gap-2 rounded-none bg-primary px-4 py-2 font-mono text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Preview Synthetic Sample</span>
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
};

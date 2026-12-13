import React from 'react';
import {
  FlaskConical,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { SlideTabItem, SlideTabs } from '@/components/ui/slide-tabs';
import { Spinner } from '@/components/ui/xevrion-loader-set';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';
import { PrimaryTabId } from '../types/atmograph';
import { AtmoGraphLogo } from './AtmoGraphLogo';
import { StatusIndicator } from './StatusBadge';

const PRIMARY_TABS: SlideTabItem[] = [
  { id: 'overview', label: 'Overview', title: 'Global Overview & Disruption Monitor' },
  { id: 'intelligence', label: 'NLP & Predict', title: 'News NLP Extraction & GNN Impact Prediction' },
  { id: 'network', label: 'Graph & Network', title: 'Supply Chain Graph Explorer & Entities Directory' },
  { id: 'reports', label: 'Reports & Health', title: 'Reports, Analytics & System Health' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    theme,
    toggleTheme,
    activeTab,
    setActiveTab,
    systemHealth,
    refreshBackendData,
    isSyntheticPreview,
    setSyntheticPreview,
  } = useAtmoGraphStore();

  const backendReachable =
    systemHealth.root.reachable ||
    systemHealth.health.reachable ||
    systemHealth.graphHealth.reachable;

  return (
    <div className="relative min-h-screen bg-background text-foreground flex flex-col transition-colors duration-200">
      {/* Subtle architectural hairline grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 opacity-[0.035] dark:opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
          backgroundSize: '72px 72px',
        }}
      />

      {/* Top Architectural Monochrome Header with SlideTabs & Theme Toggle */}
      <header className="sticky top-0 z-40 border-b border-black/15 bg-white/95 backdrop-blur-md dark:border-white/15 dark:bg-[#050505]/95">
        <div className="mx-auto flex max-w-[1440px] flex-col xl:flex-row xl:h-16 xl:items-center xl:justify-between gap-2 px-3 py-2 xl:py-0 sm:px-6">
          {/* Top Row on Narrow Screens / Brand + Actions on Desktop */}
          <div className="flex items-center justify-between gap-2 sm:gap-3 xl:contents">
            {/* Brand: Stark Square Emblem & Bold AtmoGraph Wordmark */}
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-2.5 sm:gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary xl:order-1 shrink-0"
            >
              <AtmoGraphLogo className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 text-[#0a0a0a] dark:text-[#ffffff]" />
              <span className="text-lg sm:text-2xl lg:text-[26px] font-bold tracking-[-0.03em] text-foreground font-display whitespace-nowrap leading-none">
                AtmoGraph
              </span>
            </button>

            {/* Right Status, Sync, and Bright/Dark Theme Switch Button */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 xl:order-3">
              {isSyntheticPreview ? (
                <button
                  type="button"
                  onClick={() => setSyntheticPreview(false)}
                  className="inline-flex items-center gap-1.5 rounded-none border border-amber-600/45 bg-amber-50 px-2 py-1.5 font-mono text-[11px] sm:px-3 sm:text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-400/45 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-950/85 whitespace-nowrap shrink-0"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Exit Synthetic</span>
                </button>
              ) : (
                <StatusIndicator
                  label={backendReachable ? 'FastAPI Online' : 'FastAPI Offline'}
                  tone={backendReachable ? 'success' : 'danger'}
                />
              )}

              <button
                type="button"
                onClick={() => void refreshBackendData()}
                disabled={systemHealth.checking}
                aria-label="Sync backend"
                className="inline-flex items-center gap-1.5 rounded-none border border-black/20 bg-transparent px-2 py-1.5 sm:px-3 font-mono text-xs font-medium text-foreground transition-colors hover:border-black hover:bg-black hover:text-white disabled:opacity-60 dark:border-white/25 dark:hover:border-white dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap shrink-0"
              >
                {systemHealth.checking ? (
                  <Spinner className="scale-50 -mx-1.5 text-primary" label="Syncing backend" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span className="hidden md:inline">Sync</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to bright theme' : 'Switch to dark theme'}
                title={theme === 'dark' ? 'Switch to bright theme' : 'Switch to dark theme'}
                className="inline-flex items-center gap-1.5 rounded-none border border-black bg-[#0a0a0a] px-2 py-1.5 sm:px-3 font-mono text-xs font-medium text-white transition-colors hover:bg-[#262626] dark:border-white dark:bg-white dark:text-[#010101] dark:hover:bg-[#e5e5e5] whitespace-nowrap shrink-0"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Bright</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Dark</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Animated SlideTabs Primary Navigation */}
          <nav
            className="flex justify-start sm:justify-center overflow-x-auto no-scrollbar xl:order-2"
            aria-label="Primary navigation"
          >
            <SlideTabs
              tabs={PRIMARY_TABS}
              activeId={activeTab}
              onSelect={(id) => setActiveTab(id as PrimaryTabId)}
              className="sm:mx-auto"
            />
          </nav>
        </div>
      </header>

      {/* Synthetic Preview Notice Banner */}
      {isSyntheticPreview && (
        <div className="border-b border-amber-600/35 bg-amber-50 px-4 py-2 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200 sm:px-6">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Synthetic Preview Mode Active:</strong> Displaying local synthetic reference data for demonstration. Experimental model outputs are synthetic and not real-world forecasts.
            </span>
            <button
              type="button"
              onClick={() => setSyntheticPreview(false)}
              className="font-mono font-medium underline hover:opacity-80 whitespace-nowrap"
            >
              Switch back to Live FastAPI
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-[1440px]">{children}</div>
      </main>
    </div>
  );
};

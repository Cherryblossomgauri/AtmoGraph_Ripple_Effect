import React, { useState } from 'react';
import { Check, FlaskConical, RefreshCw, Server } from 'lucide-react';
import { LoaderSet, Spinner } from '@/components/ui/xevrion-loader-set';
import { StatusIndicator } from '../components/StatusBadge';
import { DEFAULT_API_BASE_URL } from '../services/apiClient';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';

export const SettingsHealthPage: React.FC = () => {
  const {
    apiBaseUrl,
    updateApiBaseUrl,
    systemHealth,
    refreshBackendData,
    graphStats,
    graphSchema,
    graphData,
    isSyntheticPreview,
    setSyntheticPreview,
  } = useAtmoGraphStore();

  const [urlDraft, setUrlDraft] = useState(apiBaseUrl);
  const [savedFlag, setSavedFlag] = useState(false);

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    updateApiBaseUrl(urlDraft);
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 2000);
  };

  const fastApiOnline = systemHealth.root.reachable;
  const neo4jConnected = systemHealth.health.reachable || systemHealth.graphHealth.reachable;

  return (
    <div className="space-y-6">
      {/* API Endpoint Configuration */}
      <section className="glass-panel rounded-none p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
              FastAPI Backend Configuration
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Configure the FastAPI base URL (defaults to <code className="font-mono text-foreground">VITE_API_BASE_URL</code> or <code className="font-mono text-foreground">{DEFAULT_API_BASE_URL}</code>).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshBackendData(true)}
            disabled={systemHealth.checking}
            className="inline-flex items-center gap-1.5 rounded-none border border-black/20 bg-white px-3.5 py-2 text-xs font-mono font-medium text-foreground hover:bg-black hover:text-white disabled:opacity-50 dark:border-white/20 dark:bg-[#111111] dark:hover:bg-white dark:hover:text-[#010101]"
          >
            {systemHealth.checking ? (
              <Spinner className="scale-50 -mx-1.5 text-primary" label="Running health checks" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>Run Full Health Checks</span>
          </button>
        </div>

        <form onSubmit={handleSaveUrl} className="mt-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[260px]">
            <label htmlFor="api-base-url-input" className="mb-1 block text-xs font-mono font-medium text-muted-foreground">
              API Base URL
            </label>
            <input
              id="api-base-url-input"
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder={DEFAULT_API_BASE_URL}
              className="w-full rounded-none border border-black/20 bg-white px-3 py-2 text-xs font-mono text-foreground focus:border-primary focus:outline-none dark:border-white/20 dark:bg-[#0b0b0b]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-none bg-primary px-4 py-2 text-xs font-mono font-semibold text-primary-foreground hover:opacity-90 whitespace-nowrap"
          >
            {savedFlag ? <Check className="h-3.5 w-3.5" /> : <Server className="h-3.5 w-3.5" />}
            <span>{savedFlag ? 'Saved' : 'Save Endpoint'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setUrlDraft(DEFAULT_API_BASE_URL);
              updateApiBaseUrl(DEFAULT_API_BASE_URL);
            }}
            className="rounded-none border border-black/20 bg-white px-3.5 py-2 text-xs font-mono font-medium text-foreground hover:bg-black hover:text-white dark:border-white/20 dark:bg-[#111111] dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
          >
            Reset Default
          </button>
        </form>
      </section>

      {/* System Health Summary Grid */}
      <section className="glass-panel rounded-none p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
              System Health Summary
            </h2>
            <p className="text-xs text-muted-foreground">
              Live probe results across FastAPI, Neo4j, NLP, and GNN inference readiness
            </p>
          </div>
          {systemHealth.lastCheckedAt && (
            <span className="text-xs font-mono text-muted-foreground tabular-nums">
              Last checked: {new Date(systemHealth.lastCheckedAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* FastAPI Root */}
          <div className="glass-inset rounded-none p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">FastAPI Backend (GET /)</span>
              <StatusIndicator
                label={fastApiOnline ? 'Online' : 'Offline'}
                tone={fastApiOnline ? 'success' : 'danger'}
                compact
              />
            </div>
            <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
              Latency: {systemHealth.root.latencyMs !== null ? `${systemHealth.root.latencyMs} ms` : 'Not Available'}
            </div>
            {systemHealth.root.error && (
              <p className="text-[11px] text-red-700 dark:text-red-300">{systemHealth.root.error}</p>
            )}
          </div>

          {/* Neo4j Health */}
          <div className="glass-inset rounded-none p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Neo4j Connectivity (GET /health)</span>
              <StatusIndicator
                label={neo4jConnected ? 'Healthy' : 'Unavailable'}
                tone={neo4jConnected ? 'success' : 'danger'}
                compact
              />
            </div>
            <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
              /graph/health: {systemHealth.graphHealth.reachable ? systemHealth.graphHealth.statusText : 'Unreachable'}
            </div>
            {systemHealth.health.error && (
              <p className="text-[11px] text-red-700 dark:text-red-300">{systemHealth.health.error}</p>
            )}
          </div>

          {/* NLP & GNN Pipeline Status */}
          <div className="glass-inset rounded-none p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">NLP Pipeline (GET /nlp/status)</span>
              <StatusIndicator
                label={
                  systemHealth.nlpStatus.reachable
                    ? systemHealth.nlpStatus.statusText
                    : fastApiOnline
                    ? 'Click Run Full Checks'
                    : 'Unavailable'
                }
                tone={
                  systemHealth.nlpStatus.reachable
                    ? 'success'
                    : fastApiOnline
                    ? 'neutral'
                    : 'danger'
                }
                compact
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {systemHealth.nlpStatus.payload
                ? JSON.stringify(systemHealth.nlpStatus.payload).slice(0, 140)
                : 'Diagnoses loaded NLP + GNN pipeline components on POST /analyze & POST /predict/natural-language.'}
            </p>
          </div>

          {/* GNN Model Availability */}
          <div className="glass-inset rounded-none p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">GNN Prediction Endpoint</span>
              <StatusIndicator
                label={fastApiOnline ? 'Experimental Active' : 'Unavailable'}
                tone={fastApiOnline ? 'warning' : 'danger'}
                compact
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Connected to <code className="font-mono text-foreground">POST /predict/natural-language</code>. Trained on synthetic scenarios; proxy approximations are flagged in warnings.
            </p>
          </div>

          {/* API Response Status */}
          <div className="glass-inset rounded-none p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Graph Data Sync (GET /graph)</span>
              <StatusIndicator
                label={graphData.nodes.length > 0 ? 'Loaded' : 'Empty'}
                tone={graphData.nodes.length > 0 ? 'success' : 'neutral'}
                compact
              />
            </div>
            <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
              Loaded in UI: {graphData.nodes.length} nodes · {graphData.edges.length} edges
            </div>
          </div>

          {/* Synthetic Preview Mode Control */}
          <div className="glass-inset rounded-none p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Offline Synthetic Preview</span>
              <StatusIndicator
                label={isSyntheticPreview ? 'Active' : 'Disabled'}
                tone={isSyntheticPreview ? 'warning' : 'neutral'}
                compact
              />
            </div>
            <button
              type="button"
              onClick={() => setSyntheticPreview(!isSyntheticPreview)}
              className="mt-1 inline-flex items-center gap-1.5 rounded-none border border-black/20 bg-white px-2.5 py-1.5 text-xs font-mono font-medium text-foreground hover:bg-black hover:text-white dark:border-white/20 dark:bg-[#111111] dark:hover:bg-white dark:hover:text-[#010101]"
            >
              <FlaskConical className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
              <span>{isSyntheticPreview ? 'Disable Synthetic Preview' : 'Enable Synthetic Preview'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Graph Statistics & Schema */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="glass-panel rounded-none p-5">
          <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Graph Statistics (GET /graph/stats)
          </h3>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">Total Graph Nodes</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-foreground">
                {graphStats?.totalNodes ?? (graphData.nodes.length || 'Not Available')}
              </div>
            </div>
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">Total Relationships</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-foreground">
                {graphStats?.totalRelationships ?? (graphData.edges.length || 'Not Available')}
              </div>
            </div>
          </div>

          {graphStats && Object.keys(graphStats.nodeCountsByLabel).length > 0 && (
            <div className="mt-4 space-y-1.5 text-xs">
              <div className="font-mono font-medium text-muted-foreground">Nodes by Label</div>
              {Object.entries(graphStats.nodeCountsByLabel).map(([label, count]) => (
                <div key={label} className="flex justify-between border-b border-border py-1.5">
                  <span className="font-mono text-foreground">{label}</span>
                  <span className="font-mono tabular-nums text-foreground">{count}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="glass-panel rounded-none p-5 space-y-4">
          <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Graph Schema &amp; Data Provenance
          </h3>
          <div className="space-y-3 text-xs">
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">Node Labels (GET /graph/schema)</div>
              <div className="mt-1.5 font-mono text-foreground">
                {graphSchema && graphSchema.nodeLabels.length > 0
                  ? graphSchema.nodeLabels.join(' · ')
                  : 'Not Available'}
              </div>
            </div>
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">Relationship Types (GET /graph/schema)</div>
              <div className="mt-1.5 font-mono text-foreground">
                {graphSchema && graphSchema.relationshipTypes.length > 0
                  ? graphSchema.relationshipTypes.join(' · ')
                  : 'Not Available'}
              </div>
            </div>
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">Data Provenance &amp; Limitations</div>
              <p className="mt-1.5 leading-relaxed text-foreground">
                Current AtmoGraph knowledge graph records and GNN scenario labels are synthetic research datasets. Missing durations and severities are strictly preserved as &ldquo;Unknown&rdquo; or &ldquo;Not specified&rdquo;.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Integrated Xevrion Loader Set Preview */}
      <section className="glass-panel rounded-none p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
              Async Loading State Primitives
            </h3>
            <p className="text-xs text-muted-foreground">
              Interactive preview of the four CSS-driven completion loaders used across graph sync, NLP extraction, and GNN inference.
            </p>
          </div>
        </div>
        <div className="flex justify-center py-2">
          <LoaderSet />
        </div>
      </section>
    </div>
  );
};

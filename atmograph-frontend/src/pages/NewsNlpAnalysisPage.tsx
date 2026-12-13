import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Code2,
  FileSearch,
  FlaskConical,
  GitBranch,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  IndeterminateBar,
  PulseDots,
  Spinner,
} from '@/components/ui/xevrion-loader-set';
import { StatusIndicator } from '../components/StatusBadge';
import { EXAMPLE_NEWS_PROMPTS } from '../constants/disruptionTaxonomy';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';
import { NormalizedEntity } from '../types/atmograph';

const ENTITY_GROUP_ORDER: NormalizedEntity['group'][] = [
  'Countries',
  'Ports',
  'Shipping Routes',
  'Industries',
  'Facilities',
  'Organizations',
  'Dates',
  'Durations',
];

export const NewsNlpAnalysisPage: React.FC = () => {
  const {
    activeAnalysis,
    analyzingNlp,
    predictingImpact,
    nlpError,
    runNlpAnalysis,
    runNaturalLanguagePrediction,
    openInGraphExplorer,
    openImpactPredictionForAnalysis,
    isSyntheticPreview,
    setSyntheticPreview,
    systemHealth,
  } = useAtmoGraphStore();

  const [textInput, setTextInput] = useState<string>(
    activeAnalysis?.inputText || EXAMPLE_NEWS_PROMPTS[0].text
  );
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    if (activeAnalysis?.inputText) {
      setTextInput(activeAnalysis.inputText);
    }
  }, [activeAnalysis?.id]);

  const backendReachable =
    systemHealth.root.reachable ||
    systemHealth.health.reachable ||
    systemHealth.graphHealth.reachable;

  const matchedNodeIds = activeAnalysis
    ? activeAnalysis.entities
        .map((e) => e.graphNodeId)
        .filter((id): id is string => Boolean(id))
    : [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runNlpAnalysis(textInput);
  };

  const handlePredictImpact = async () => {
    if (!activeAnalysis) return;
    if (activeAnalysis.prediction) {
      openImpactPredictionForAnalysis(activeAnalysis);
      return;
    }
    const res = await runNaturalLanguagePrediction(activeAnalysis.inputText);
    if (res) {
      openImpactPredictionForAnalysis(res);
    }
  };

  return (
    <div className="space-y-6">
      {/* Input Workspace */}
      <section className="glass-panel rounded-none p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
              Disruption News &amp; Report Input
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Paste a maritime bulletin, news article, or disruption report to run entity extraction and Neo4j graph resolution via POST /analyze.
            </p>
          </div>
          {!backendReachable && !isSyntheticPreview && (
            <button
              type="button"
              onClick={() => setSyntheticPreview(true)}
              className="inline-flex items-center gap-1.5 rounded-none border border-black/25 bg-transparent px-3 py-1.5 font-mono text-xs font-medium text-foreground hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Use Synthetic Sample Offline</span>
            </button>
          )}
        </div>

        {/* Example Suggestions */}
        <div className="mt-4">
          <div className="mb-2 font-mono text-[11px] font-medium text-muted-foreground">
            Example Input Suggestions
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {EXAMPLE_NEWS_PROMPTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => setTextInput(sample.text)}
                className="glass-inset rounded-none p-3 text-left transition-colors duration-150 hover:border-black/40 dark:hover:border-white/40"
              >
                <div className="text-xs font-semibold text-foreground truncate">
                  {sample.title}
                </div>
                <div className="mt-1 font-mono text-[11px] text-muted-foreground truncate">
                  {sample.tag}
                </div>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div>
            <label htmlFor="nlp-article-input" className="sr-only">
              News article or disruption description
            </label>
            <textarea
              id="nlp-article-input"
              rows={5}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Paste a news article or disruption description (e.g., A major factory shutdown in Japan is disrupting semiconductor exports for five days.)"
              className="w-full rounded-none border border-black/20 bg-white p-3.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-black focus:outline-none dark:border-white/20 dark:bg-[#0d0d0d] dark:focus:border-white"
            />
          </div>

          {analyzingNlp && (
            <div className="glass-inset flex flex-wrap items-center justify-between gap-3 rounded-none px-4 py-3">
              <div className="flex items-center gap-3">
                <PulseDots label="Analyzing disruption text" className="text-primary" />
                <span className="text-xs font-medium text-foreground">
                  Running NLP extraction and Neo4j entity resolution...
                </span>
              </div>
              <IndeterminateBar className="w-32 text-primary" label="Processing NLP request" />
            </div>
          )}

          {nlpError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-none border border-red-600/35 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <div className="flex-1">
                <span>{nlpError}</span>
                {!isSyntheticPreview && (
                  <button
                    type="button"
                    onClick={() => setSyntheticPreview(true)}
                    className="ml-2 font-medium underline hover:opacity-80"
                  >
                    Switch to Synthetic Preview to test UI
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono text-xs text-muted-foreground tabular-nums">
              {textInput.trim().length} characters
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setTextInput('')}
                className="inline-flex items-center gap-1.5 rounded-none border border-black/20 bg-transparent px-4 py-2 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
              <button
                type="submit"
                disabled={analyzingNlp}
                className="inline-flex items-center gap-2 rounded-none bg-primary px-5 py-2 font-mono text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
              >
                {analyzingNlp ? (
                  <Spinner className="scale-50 -mx-1.5 text-primary-foreground" label="Analyzing news" />
                ) : (
                  <FileSearch className="h-3.5 w-3.5" />
                )}
                <span>{analyzingNlp ? 'Analyzing...' : 'Analyze News'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Analysis Results Section */}
      {!activeAnalysis ? (
        <section className="glass-panel rounded-none border-dashed p-8 text-center">
          <p className="text-sm font-semibold text-foreground">
            No NLP Analysis Result Selected
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Submit an article above to inspect extracted entities, event classification, reported duration, and Neo4j node resolution.
          </p>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Action Header Bar */}
          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-none px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-foreground">
                Analysis Results ({activeAnalysis.entityCount} Entities Extracted)
              </span>
              <span className="text-muted-foreground" aria-hidden="true">·</span>
              <StatusIndicator
                label={
                  activeAnalysis.isSyntheticSample
                    ? 'Synthetic Sample Output'
                    : 'Live FastAPI Response'
                }
                tone={activeAnalysis.isSyntheticSample ? 'warning' : 'success'}
                compact
              />
              <span className="text-muted-foreground" aria-hidden="true">·</span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {new Date(activeAnalysis.analyzedAt).toLocaleString()}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-none border border-black/20 bg-transparent px-3 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>{showRawJson ? 'Hide Raw JSON' : 'Inspect Raw JSON'}</span>
              </button>
              <button
                type="button"
                disabled={matchedNodeIds.length === 0}
                onClick={() => openInGraphExplorer(matchedNodeIds)}
                className="inline-flex items-center gap-1.5 rounded-none border border-black/25 bg-transparent px-3.5 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white disabled:opacity-40 dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>View Identified Entities in Graph Explorer</span>
              </button>
              <button
                type="button"
                disabled={predictingImpact}
                onClick={() => void handlePredictImpact()}
                className="inline-flex items-center gap-1.5 rounded-none bg-primary px-3.5 py-1.5 font-mono text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                {predictingImpact ? (
                  <Spinner className="scale-50 -mx-1.5 text-primary-foreground" label="Running GNN" />
                ) : (
                  <GitBranch className="h-3.5 w-3.5" />
                )}
                <span>{predictingImpact ? 'Running GNN...' : 'Run Impact Prediction'}</span>
              </button>
            </div>
          </div>

          {showRawJson && (
            <pre className="glass-panel max-h-72 overflow-auto rounded-none p-4 text-xs font-mono text-foreground">
              {JSON.stringify(activeAnalysis.rawResponse, null, 2)}
            </pre>
          )}

          {/* 3 Core Result Cards */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Card 1: Disruption Information */}
            <section className="glass-panel lg:col-span-5 rounded-none p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-lg font-medium tracking-tight text-foreground font-display">
                  Disruption Information
                </h3>
                <StatusIndicator
                  label={activeAnalysis.disruptionExtraction.eventStatus}
                  compact
                />
              </div>

              <dl className="space-y-3 text-xs">
                <div className="flex items-start justify-between gap-4 border-b border-border pb-2.5">
                  <dt className="text-muted-foreground">Event Category</dt>
                  <dd className="text-right font-medium text-foreground">
                    {activeAnalysis.disruptionExtraction.eventTypes.length > 0
                      ? activeAnalysis.disruptionExtraction.eventTypes.join(', ')
                      : 'Unclassified'}
                  </dd>
                </div>

                <div className="flex items-start justify-between gap-4 border-b border-border pb-2.5">
                  <dt className="text-muted-foreground">Target Type</dt>
                  <dd className="text-right font-medium text-foreground">
                    {activeAnalysis.disruptionExtraction.targetTypes.length > 0
                      ? activeAnalysis.disruptionExtraction.targetTypes.join(', ')
                      : 'Not specified'}
                  </dd>
                </div>

                <div className="flex items-start justify-between gap-4 border-b border-border pb-2.5">
                  <dt className="text-muted-foreground">Severity</dt>
                  <dd>
                    <StatusIndicator
                      label={activeAnalysis.disruptionExtraction.severity}
                      tone={
                        activeAnalysis.disruptionExtraction.severity === 'Not specified'
                          ? 'neutral'
                          : undefined
                      }
                      compact
                    />
                  </dd>
                </div>

                <div className="flex items-start justify-between gap-4 border-b border-border pb-2.5">
                  <dt className="text-muted-foreground">Reported Duration</dt>
                  <dd className="font-mono font-medium text-foreground tabular-nums">
                    {activeAnalysis.disruptionExtraction.reportedDuration}
                  </dd>
                </div>

                <div className="flex items-start justify-between gap-4 border-b border-border pb-2.5">
                  <dt className="text-muted-foreground">GNN Model Compatibility</dt>
                  <dd>
                    <StatusIndicator
                      label={activeAnalysis.modelCompatibility.status}
                      compact
                    />
                  </dd>
                </div>
              </dl>

              <p className="glass-inset rounded-none p-3 text-xs text-muted-foreground leading-relaxed">
                {activeAnalysis.modelCompatibility.reason}
              </p>

              <div>
                <div className="text-xs font-medium text-muted-foreground">
                  Evidence Extracted from Text
                </div>
                {activeAnalysis.disruptionExtraction.eventEvidence.length === 0 ? (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    No explicit textual evidence spans returned.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {activeAnalysis.disruptionExtraction.eventEvidence.map((ev, i) => (
                      <li
                        key={i}
                        className="glass-inset rounded-none px-3 py-2 text-xs italic text-foreground"
                      >
                        &ldquo;{ev}&rdquo;
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Card 2: Extracted Entities */}
            <section className="glass-panel lg:col-span-7 rounded-none p-5">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-lg font-medium tracking-tight text-foreground font-display">
                  Extracted Entities by Type
                </h3>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Calendar dates &amp; durations separated
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {ENTITY_GROUP_ORDER.map((groupName) => {
                  const items = activeAnalysis.entitiesByGroup[groupName] ?? [];
                  return (
                    <div
                      key={groupName}
                      className="glass-inset rounded-none p-3"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-foreground">{groupName}</span>
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {items.length}
                        </span>
                      </div>
                      {items.length === 0 ? (
                        <div className="mt-1.5 text-xs text-muted-foreground">
                          {groupName === 'Durations'
                            ? activeAnalysis.disruptionExtraction.reportedDuration === 'Unknown'
                              ? 'Unknown (not specified in text)'
                              : activeAnalysis.disruptionExtraction.reportedDuration
                            : 'None detected'}
                        </div>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {items.map((entity) => (
                            <li
                              key={entity.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="truncate text-foreground">{entity.text}</span>
                              {entity.graphNodeId && (
                                <span className="font-mono text-[11px] text-foreground shrink-0">
                                  {entity.graphNodeId}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Card 3: Entity Resolution Table */}
          <section className="glass-panel rounded-none overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
              <div>
                <h3 className="text-lg font-medium tracking-tight text-foreground font-display">
                  Entity Resolution &amp; Graph Linking
                </h3>
                <p className="text-xs text-muted-foreground">
                  Emerald: matched to Neo4j node · Amber: uncertain/partial match · Crimson: unmatched
                </p>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs font-medium tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-300">
                  Matched: {activeAnalysis.entities.filter((e) => e.resolutionStatus === 'matched').length}
                </span>
                <span className="text-amber-700 dark:text-amber-300">
                  Ambiguous: {activeAnalysis.entities.filter((e) => e.resolutionStatus === 'ambiguous').length}
                </span>
                <span className="text-red-700 dark:text-red-300">
                  Unmatched: {activeAnalysis.entities.filter((e) => e.resolutionStatus === 'unmatched').length}
                </span>
              </div>
            </div>

            {activeAnalysis.entities.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No entities returned by the NLP pipeline for this input.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-neutral-100 font-mono text-[11px] text-muted-foreground dark:bg-[#171717]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Extracted Span</th>
                      <th className="px-4 py-3 font-medium">Category</th>
                      <th className="px-4 py-3 font-medium">Resolution Status</th>
                      <th className="px-4 py-3 font-medium">Graph Node ID</th>
                      <th className="px-4 py-3 font-medium">Candidate Matches</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/10 dark:divide-white/10">
                    {activeAnalysis.entities.map((entity) => (
                      <tr key={entity.id} className="hover:bg-neutral-100 dark:hover:bg-[#191919]">
                        <td className="px-4 py-3 font-medium text-foreground">
                          {entity.text}
                        </td>
                        <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">
                          {entity.group} <span className="text-muted-foreground">({entity.rawType})</span>
                        </td>
                        <td className="px-4 py-3">
                          <StatusIndicator label={entity.resolutionStatus} compact />
                        </td>
                        <td className="px-4 py-3 font-mono text-foreground">
                          {entity.graphNodeId ? (
                            <button
                              type="button"
                              onClick={() => openInGraphExplorer([entity.graphNodeId!])}
                              className="text-foreground underline hover:opacity-75"
                            >
                              {entity.graphNodeId}
                            </button>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">
                          {entity.candidates.length === 0 ? (
                            <span className="text-muted-foreground">None</span>
                          ) : (
                            <ul className="space-y-0.5">
                              {entity.candidates.map((c, idx) => (
                                <li key={idx} className="font-mono text-[11px]">
                                  {c.name}
                                  {c.id ? ` (${c.id})` : ''}
                                  {c.score !== undefined ? ` · ${Math.round(c.score * 100)}%` : ''}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

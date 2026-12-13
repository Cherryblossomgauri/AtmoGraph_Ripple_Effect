import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, FileSearch, GitBranch, Info, Share2 } from 'lucide-react';
import { IndeterminateBar, PulseDots, Spinner } from '@/components/ui/xevrion-loader-set';
import { CytoscapeGraph } from '../components/CytoscapeGraph';
import { StatusIndicator } from '../components/StatusBadge';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';
import { GraphData } from '../types/atmograph';
import { getConnectedNeighbors } from '../utils/graphUtils';

export const ImpactPredictionPage: React.FC = () => {
  const {
    theme,
    activeAnalysis,
    nlpHistory,
    setActiveAnalysis,
    setActivePage,
    graphData,
    openInGraphExplorer,
    runNaturalLanguagePrediction,
    predictingImpact,
    nlpError,
  } = useAtmoGraphStore();

  const isDark = theme === 'dark';

  const [selectedAffectedId, setSelectedAffectedId] = useState<string | null>(null);
  const [topK, setTopK] = useState<number>(10);
  const [allowProxyEvents, setAllowProxyEvents] = useState<boolean>(true);

  const prediction = activeAnalysis?.prediction ?? null;
  const compatStatus = activeAnalysis?.modelCompatibility.status ?? 'unknown';

  const chartTooltipStyle = useMemo(
    () => ({
      backgroundColor: isDark ? '#0d0d0d' : '#ffffff',
      borderColor: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(10, 10, 10, 0.2)',
      borderRadius: '0px',
      fontSize: '12px',
      color: isDark ? '#ffffff' : '#0a0a0a',
    }),
    [isDark]
  );

  const propagationSubgraph: GraphData = useMemo(() => {
    if (!prediction || !prediction.available) return { nodes: [], edges: [] };
    const idSet = new Set(prediction.affectedNodeIds);
    const nodes = graphData.nodes.filter((n) => idSet.has(n.id));
    const edges = graphData.edges.filter(
      (e) => idSet.has(e.source) && idSet.has(e.target)
    );
    if (nodes.length > 0) return { nodes, edges };

    const pathNodes = new Map<string, { id: string; label: string }>();
    prediction.dependencyPaths.forEach((p) => {
      if (p.from) pathNodes.set(p.from, { id: p.from, label: p.from });
      if (p.to) pathNodes.set(p.to, { id: p.to, label: p.to });
    });
    return {
      nodes: Array.from(pathNodes.values()).map((n) => ({
        id: n.id,
        label: n.label,
        category: 'Industry' as const,
        rawLabels: ['PredictedNode'],
        properties: {},
      })),
      edges: prediction.dependencyPaths.map((p, idx) => ({
        id: `pred-edge-${idx}`,
        source: p.from,
        target: p.to,
        type: p.relationship,
        properties: { probability: p.probability },
      })),
    };
  }, [prediction, graphData]);

  const selectedDownstream = useMemo(() => {
    if (!selectedAffectedId) return [];
    return getConnectedNeighbors(graphData, selectedAffectedId);
  }, [graphData, selectedAffectedId]);

  const probabilityChartData = useMemo(() => {
    if (!prediction) return [];
    return prediction.affectedIndustries.map((item) => ({
      name: item.industryName,
      probabilityPct: Math.round(item.impactProbability * 100),
      delayDays: item.estimatedDelayDays ?? 0,
      depth: item.propagationDepth,
    }));
  }, [prediction]);

  const inputCls =
    'w-full rounded-none border border-black/20 bg-white px-3 py-2 text-xs text-foreground focus:border-black focus:outline-none dark:border-white/20 dark:bg-[#0d0d0d] dark:focus:border-white';

  return (
    <div className="space-y-6">
      {/* Experimental Model & Synthetic Data Disclaimer */}
      <div className="flex items-start gap-3 rounded-none border border-black/15 bg-neutral-100 p-4 text-xs text-neutral-800 dark:border-white/15 dark:bg-[#141414] dark:text-neutral-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
        <div className="leading-relaxed">
          <strong className="text-foreground">Experimental GNN Capability &amp; Synthetic Data Notice:</strong> Predictions displayed on this page come strictly from <code className="bg-white px-1.5 py-0.5 text-foreground dark:bg-[#090909]">POST /predict/natural-language</code> or <code className="bg-white px-1.5 py-0.5 text-foreground dark:bg-[#090909]">POST /analyze</code>. AtmoGraph currently uses synthetic datasets and synthetic scenario labels; experimental predictions do not represent validated real-world forecasts.
        </div>
      </div>

      {/* Scenario Selector + GNN Inference Parameters */}
      {activeAnalysis && (
        <section className="glass-panel rounded-none p-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 items-end">
            <div className="lg:col-span-6">
              <label htmlFor="prediction-analysis-select" className="mb-1.5 block font-mono text-[11px] font-medium text-muted-foreground">
                Analyzed Scenario
              </label>
              <select
                id="prediction-analysis-select"
                value={activeAnalysis.id}
                onChange={(e) => {
                  const found = nlpHistory.find((h) => h.id === e.target.value);
                  if (found) {
                    setActiveAnalysis(found);
                    setSelectedAffectedId(null);
                  }
                }}
                className={inputCls}
              >
                {(nlpHistory.length > 0 ? nlpHistory : [activeAnalysis]).map((item) => (
                  <option key={item.id} value={item.id}>
                    {(item.disruptionExtraction.eventTypes.join(', ') || 'Unclassified') +
                      ' — ' +
                      item.inputText.slice(0, 75)}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="predict-top-k" className="mb-1.5 block font-mono text-[11px] font-medium text-muted-foreground">
                Top K Industries
              </label>
              <input
                id="predict-top-k"
                type="number"
                min={1}
                max={50}
                value={topK}
                onChange={(e) => setTopK(Math.max(1, Math.min(50, Number(e.target.value) || 10)))}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>

            <div className="lg:col-span-2 flex items-center gap-2 py-2">
              <input
                id="allow-proxy-events"
                type="checkbox"
                checked={allowProxyEvents}
                onChange={(e) => setAllowProxyEvents(e.target.checked)}
                className="h-4 w-4 border-border accent-primary"
              />
              <label htmlFor="allow-proxy-events" className="text-xs text-foreground">
                Allow proxy events
              </label>
            </div>

            <div className="lg:col-span-2">
              <button
                type="button"
                disabled={predictingImpact}
                onClick={() =>
                  void runNaturalLanguagePrediction(activeAnalysis.inputText, {
                    topK,
                    allowProxyEvents,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-none bg-primary px-3.5 py-2 font-mono text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                {predictingImpact ? (
                  <Spinner className="scale-50 -mx-1.5 text-primary-foreground" label="Predicting ripple impact" />
                ) : (
                  <GitBranch className="h-3.5 w-3.5" />
                )}
                <span>{predictingImpact ? 'Predicting...' : 'Run GNN Prediction'}</span>
              </button>
            </div>
          </div>

          {predictingImpact && (
            <div className="glass-inset flex flex-wrap items-center justify-between gap-3 rounded-none px-4 py-2.5">
              <div className="flex items-center gap-3">
                <PulseDots label="Running GNN inference" className="text-primary" />
                <span className="text-xs font-medium text-foreground">
                  Executing experimental GNN ripple propagation via POST /predict/natural-language...
                </span>
              </div>
              <IndeterminateBar className="w-32 text-primary" label="Running prediction" />
            </div>
          )}

          {nlpError && (
            <div className="rounded-none border border-red-600/35 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-200">
              {nlpError}
            </div>
          )}
        </section>
      )}

      {!activeAnalysis ? (
        <section className="glass-panel rounded-none p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-none border border-black/20 bg-neutral-100 text-foreground dark:border-white/20 dark:bg-[#171717]">
            <GitBranch className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-medium text-foreground font-display">
            No Disruption Scenario Selected
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-xs text-muted-foreground">
            Analyze a news report above in News &amp; NLP Analysis first to check GNN model compatibility and run natural-language impact prediction.
          </p>
          <button
            type="button"
            onClick={() => setActivePage('news-nlp')}
            className="mt-5 inline-flex items-center gap-2 rounded-none bg-primary px-4 py-2 font-mono text-xs font-medium text-primary-foreground hover:opacity-90"
          >
            <FileSearch className="h-3.5 w-3.5" />
            <span>Scroll to News &amp; NLP Input</span>
          </button>
        </section>
      ) : (
        <>
          {prediction?.warnings && prediction.warnings.length > 0 && (
            <div className="rounded-none border border-amber-600/35 bg-amber-50 p-4 text-xs text-amber-950 space-y-1 dark:bg-amber-950/45 dark:text-amber-100">
              <div className="font-semibold text-amber-900 dark:text-amber-200">Model Warnings &amp; Approximations</div>
              <ul className="list-disc pl-4 space-y-0.5">
                {prediction.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Prediction Summary Card */}
          <section className="glass-panel rounded-none p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
                  Prediction Summary
                </h2>
                <p className="text-xs text-muted-foreground">
                  Reported event metadata vs. GNN prediction eligibility
                </p>
              </div>
              <StatusIndicator
                label={
                  prediction?.available
                    ? prediction.isExperimentalSynthetic
                      ? 'Experimental Synthetic Prediction'
                      : 'Prediction Available'
                    : compatStatus === 'unsupported'
                    ? 'Unsupported by Current Model'
                    : 'Prediction Unavailable'
                }
                tone={
                  prediction?.available
                    ? 'info'
                    : compatStatus === 'unsupported'
                    ? 'danger'
                    : 'warning'
                }
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6 text-xs">
              <div className="glass-inset lg:col-span-2 rounded-none p-3">
                <div className="text-muted-foreground">Original Disruption</div>
                <div className="mt-1 font-semibold text-foreground line-clamp-2">
                  {prediction?.originalDisruption ??
                    (activeAnalysis.disruptionExtraction.eventTypes.join(', ') || 'Unclassified')}
                </div>
              </div>
              <div className="glass-inset rounded-none p-3">
                <div className="text-muted-foreground">Target Entity</div>
                <div className="mt-1 font-semibold text-foreground">
                  {prediction?.targetEntity ??
                    activeAnalysis.entities.find((e) => e.resolutionStatus === 'matched')?.text ??
                    'Not specified'}
                </div>
              </div>
              <div className="glass-inset rounded-none p-3">
                <div className="text-muted-foreground">Target Type</div>
                <div className="mt-1 font-semibold text-foreground">
                  {prediction?.targetType ??
                    (activeAnalysis.disruptionExtraction.targetTypes.join(', ') || 'Not specified')}
                </div>
              </div>
              <div className="glass-inset rounded-none p-3">
                <div className="text-muted-foreground">Reported Duration</div>
                <div className="mt-1 font-mono font-medium text-foreground tabular-nums">
                  {activeAnalysis.disruptionExtraction.reportedDuration}
                </div>
              </div>
              <div className="glass-inset rounded-none p-3">
                <div className="text-muted-foreground">Model Est. Duration</div>
                <div className="mt-1 font-mono font-medium text-foreground tabular-nums">
                  {prediction?.modelEstimatedDurationDays !== null &&
                  prediction?.modelEstimatedDurationDays !== undefined
                    ? `${prediction.modelEstimatedDurationDays} days (est.)`
                    : 'Not Available'}
                </div>
              </div>
            </div>
          </section>

          {/* Explicit Unsupported / Unavailable State when backend did not return GNN predictions */}
          {!prediction || !prediction.available ? (
            <section className="glass-panel rounded-none border-amber-600/35 p-6">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    {compatStatus === 'unsupported'
                      ? 'Event or Target Unsupported by Current GNN Model'
                      : 'GNN Impact Prediction Not Yet Executed or Unavailable'}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {prediction?.statusReason ??
                      activeAnalysis.modelCompatibility.reason ??
                      'Click Run GNN Prediction above to invoke POST /predict/natural-language on the backend.'}
                  </p>
                  <div className="pt-2 flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const matched = activeAnalysis.entities
                          .map((e) => e.graphNodeId)
                          .filter((id): id is string => Boolean(id));
                        openInGraphExplorer(matched);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-none border border-black/25 bg-transparent px-3.5 py-2 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101]"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Explore Resolved Entities in Supply Chain Graph</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            /* Populated Prediction Visualizations */
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Impact Probability & Industry Ranking */}
                <section className="glass-panel rounded-none p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-medium tracking-tight text-foreground font-display">
                        Impact Probability by Industry (%)
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Max propagation depth: {prediction.propagationDepth ?? 'Unknown'} hops
                      </p>
                    </div>
                  </div>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={probabilityChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(10, 10, 10, 0.1)'}
                          horizontal={false}
                        />
                        <XAxis type="number" domain={[0, 100]} tick={{ fill: isDark ? '#a3a3a3' : '#525252', fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="name" width={150} tick={{ fill: isDark ? '#e5e5e5' : '#171717', fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={chartTooltipStyle} />
                        <Bar dataKey="probabilityPct" name="Impact Probability (%)" fill={isDark ? '#ffffff' : '#0a0a0a'} radius={[0, 0, 0, 0]} maxBarSize={24} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                {/* Estimated Delay Distribution */}
                <section className="glass-panel rounded-none p-5">
                  <div className="mb-4">
                    <h3 className="text-lg font-medium tracking-tight text-foreground font-display">
                      Estimated Delay Distribution (Days)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Model-estimated downstream delay (separate from reported disruption duration)
                    </p>
                  </div>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={probabilityChartData} margin={{ top: 4, right: 16, left: -12, bottom: 4 }}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(10, 10, 10, 0.1)'}
                          vertical={false}
                        />
                        <XAxis dataKey="name" tick={{ fill: isDark ? '#a3a3a3' : '#525252', fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: isDark ? '#a3a3a3' : '#525252', fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={chartTooltipStyle} />
                        <Bar dataKey="delayDays" name="Est. Delay (days)" fill={isDark ? '#d4d4d4' : '#404040'} radius={[0, 0, 0, 0]} maxBarSize={38} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Affected Industries Ranking Table + Downstream Exploration */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <section className="glass-panel xl:col-span-6 rounded-none overflow-hidden">
                  <div className="border-b border-border px-5 py-3.5">
                    <h3 className="text-lg font-medium tracking-tight text-foreground font-display">
                      Predicted Affected Industries &amp; Nodes
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Click an affected industry to inspect downstream supply-chain connections
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-neutral-100 font-mono text-[11px] text-muted-foreground dark:bg-[#171717]">
                        <tr>
                          <th className="px-4 py-3 font-medium">Industry</th>
                          <th className="px-4 py-3 text-right font-medium">Impact Prob.</th>
                          <th className="px-4 py-3 text-right font-medium">Est. Delay</th>
                          <th className="px-4 py-3 text-right font-medium">Depth</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/10 dark:divide-white/10">
                        {prediction.affectedIndustries.map((ind) => {
                          const isSelected = ind.industryId && ind.industryId === selectedAffectedId;
                          return (
                            <tr
                              key={ind.industryName}
                              onClick={() => setSelectedAffectedId(ind.industryId ?? null)}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-neutral-200/80 dark:bg-white/10'
                                  : 'hover:bg-neutral-100 dark:hover:bg-[#191919]'
                              }`}
                            >
                              <td className="px-4 py-3 font-medium text-foreground">
                                {ind.industryName}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                                {Math.round(ind.impactProbability * 100)}%
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums text-foreground">
                                {ind.estimatedDelayDays !== null
                                  ? `${ind.estimatedDelayDays} days`
                                  : 'Unknown'}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                                Hop {ind.propagationDepth}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {selectedAffectedId && (
                    <div className="border-t border-border bg-neutral-100 p-4 dark:bg-[#141414]">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-foreground">
                          Downstream &amp; Connected Graph Dependencies ({selectedDownstream.length})
                        </h4>
                        <button
                          type="button"
                          onClick={() => openInGraphExplorer([selectedAffectedId])}
                          className="font-mono text-xs font-medium text-foreground underline hover:opacity-75"
                        >
                          Open in Graph Explorer
                        </button>
                      </div>
                      {selectedDownstream.length === 0 ? (
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          No adjacent graph edges found in current loaded topology.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1 text-xs">
                          {selectedDownstream.map(({ edge, direction, neighbor }) => (
                            <li key={edge.id} className="font-mono text-[11px] text-foreground">
                              {direction === 'outgoing'
                                ? `—[${edge.type}]→ ${neighbor.label} (${neighbor.category})`
                                : `←[${edge.type}]— ${neighbor.label} (${neighbor.category})`}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </section>

                <section className="glass-panel xl:col-span-6 rounded-none p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-medium tracking-tight text-foreground font-display">
                        Propagation Network Graph
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Subgraph of predicted affected nodes and supply-chain paths
                      </p>
                    </div>
                  </div>
                  <CytoscapeGraph
                    graph={propagationSubgraph}
                    selectedNodeId={selectedAffectedId}
                    selectedEdgeId={null}
                    highlightedNodeIds={prediction.affectedNodeIds}
                    onSelectNode={(n) => setSelectedAffectedId(n?.id ?? null)}
                    onSelectEdge={() => undefined}
                    heightClassName="h-[340px]"
                  />
                </section>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

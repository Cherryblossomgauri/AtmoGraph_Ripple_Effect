import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Clock, FileSearch, Globe2, ShieldAlert } from 'lucide-react';
import { IndeterminateBar, SkeletonLines } from '@/components/ui/xevrion-loader-set';
import { KpiCard } from '../components/KpiCard';
import { RiskWorldMap } from '../components/RiskWorldMap';
import { StatusIndicator } from '../components/StatusBadge';
import { UnavailableState } from '../components/UnavailableState';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';

export const OverviewPage: React.FC = () => {
  const {
    theme,
    graphData,
    graphLoading,
    graphError,
    disruptions,
    nlpHistory,
    isSyntheticPreview,
    setSyntheticPreview,
    refreshBackendData,
    setActivePage,
    openInGraphExplorer,
    setActiveAnalysis,
    setSelectedDisruptionId,
  } = useAtmoGraphStore();

  const isDark = theme === 'dark';
  const hasGraphOrData = graphData.nodes.length > 0 || disruptions.length > 0;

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

  const kpis = useMemo(() => {
    const countries = graphData.nodes.filter((n) => n.category === 'Country');
    const ports = graphData.nodes.filter((n) => n.category === 'Port');
    const industries = graphData.nodes.filter((n) => n.category === 'Industry');

    const affectedNodeIds = new Set<string>();
    disruptions.forEach((d) => d.affectedNodeIds.forEach((id) => affectedNodeIds.add(id)));

    const affectedPortsCount = ports.filter((p) => affectedNodeIds.has(p.id)).length;
    const affectedIndustriesCount = industries.filter((i) => affectedNodeIds.has(i.id)).length;
    const activeRisksCount = disruptions.filter(
      (d) =>
        d.status.toLowerCase().includes('active') ||
        d.status.toLowerCase().includes('monitor') ||
        d.severity.toLowerCase().startsWith('high') ||
        d.severity.toLowerCase() === 'critical'
    ).length;

    return {
      totalDisruptions: hasGraphOrData ? disruptions.length : '—',
      countriesInvolved: hasGraphOrData ? countries.length : '—',
      affectedPorts: hasGraphOrData ? affectedPortsCount : '—',
      affectedIndustries: hasGraphOrData ? affectedIndustriesCount : '—',
      activeRisks: hasGraphOrData ? activeRisksCount : '—',
    };
  }, [graphData.nodes, disruptions, hasGraphOrData]);

  const categoryDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    disruptions.forEach((d) => {
      const key = d.category || 'Uncategorized';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [disruptions]);

  const affectedIndustryRanking = useMemo(() => {
    const nodeMap = new Map(graphData.nodes.map((n) => [n.id, n]));
    const counts = new Map<string, number>();
    disruptions.forEach((d) => {
      d.affectedNodeIds.forEach((id) => {
        const node = nodeMap.get(id);
        if (node && node.category === 'Industry') {
          counts.set(node.label, (counts.get(node.label) ?? 0) + 1);
        }
      });
      if (d.targetType.toLowerCase().includes('industry') && d.targetName !== 'Unspecified') {
        counts.set(d.targetName, (counts.get(d.targetName) ?? 0) + 1);
      }
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [disruptions, graphData.nodes]);

  const countryRiskDistribution = useMemo(() => {
    const counts = new Map<string, { country: string; count: number; highSeverity: number }>();
    disruptions.forEach((d) => {
      const country = d.country || 'Unknown';
      const current = counts.get(country) ?? { country, count: 0, highSeverity: 0 };
      current.count += 1;
      if (d.severity.toLowerCase().startsWith('high') || d.severity.toLowerCase() === 'critical') {
        current.highSeverity += 1;
      }
      counts.set(country, current);
    });
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [disruptions]);

  return (
    <div className="space-y-6">
      {/* Offline / Unavailable Notice */}
      {!isSyntheticPreview && graphError && (
        <UnavailableState
          title="FastAPI Backend Unavailable"
          description={graphError}
          endpointHint="Expected endpoints: GET /health, GET /graph, POST /analyze"
          onRetry={() => void refreshBackendData()}
          onEnablePreview={() => setSyntheticPreview(true)}
          previewEnabled={isSyntheticPreview}
        />
      )}

      {/* KPI Row */}
      <section aria-label="Supply chain key metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard
            label="Total Disruptions"
            value={kpis.totalDisruptions}
            sublabel={isSyntheticPreview ? 'Synthetic reference nodes' : 'From graph & session'}
            accent="rose"
          />
          <KpiCard
            label="Countries Involved"
            value={kpis.countriesInvolved}
            sublabel="Country nodes in Neo4j"
            accent="blue"
          />
          <KpiCard
            label="Affected Ports"
            value={kpis.affectedPorts}
            sublabel="Ports linked via AFFECTS"
            accent="cyan"
          />
          <KpiCard
            label="Affected Industries"
            value={kpis.affectedIndustries}
            sublabel="Industries directly impacted"
            accent="violet"
          />
          <KpiCard
            label="Active Supply Chain Risks"
            value={kpis.activeRisks}
            sublabel="Active or high-severity events"
            accent="amber"
          />
        </div>
      </section>

      {/* Main Split: Risk Map + Recent Disruptions Timeline */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="glass-panel xl:col-span-7 rounded-none p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
                Global Supply Chain Risk Map
              </h2>
              <p className="text-xs text-muted-foreground">
                Geo-located countries and maritime ports returned by the knowledge graph
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('graph-explorer')}
              className="inline-flex items-center gap-1.5 border border-black/20 px-3 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
            >
              <span>Open Full Graph</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {graphLoading ? (
            <div className="glass-inset flex h-[310px] flex-col items-center justify-center gap-3 rounded-none p-6">
              <IndeterminateBar className="w-36" label="Loading live map topology" />
              <SkeletonLines className="w-40" label="Loading map coordinates" />
              <span className="text-xs text-muted-foreground">Syncing Neo4j geo-projection...</span>
            </div>
          ) : (
            <RiskWorldMap
              graphData={graphData}
              disruptions={disruptions}
              onSelectNode={(nodeId) => openInGraphExplorer([nodeId])}
            />
          )}
        </section>

        {/* Recent Disruptions Timeline */}
        <section className="glass-panel xl:col-span-5 rounded-none p-5 flex flex-col">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
                Recent Disruptions Timeline
              </h2>
              <p className="text-xs text-muted-foreground">
                Detected disruption nodes and NLP-extracted events
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('disruption-monitor')}
              className="inline-flex items-center gap-1.5 border border-black/20 px-3 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
            >
              <span>Monitor All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {disruptions.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-none border border-dashed border-black/20 bg-neutral-50 p-6 text-center dark:border-white/20 dark:bg-[#141414]">
              <ShieldAlert className="h-6 w-6 text-muted-foreground" />
              <p className="mt-2 text-xs text-muted-foreground">
                No disruptions detected yet. Connect FastAPI or analyze a news report to populate the timeline.
              </p>
            </div>
          ) : (
            <ol className="relative space-y-3 border-l border-black/20 dark:border-white/20 pl-4 ml-1.5">
              {disruptions.slice(0, 5).map((item) => (
                <li key={item.id} className="relative">
                  <span
                    className="absolute -left-[21px] top-2.5 h-2.5 w-2.5 border border-white bg-[#0a0a0a] dark:border-[#0a0a0a] dark:bg-white"
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDisruptionId(item.id);
                      setActivePage('disruption-monitor');
                    }}
                    className="glass-inset block w-full rounded-none p-3 text-left transition-colors duration-150 hover:border-black/40 dark:hover:border-white/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {item.title}
                      </span>
                      <StatusIndicator label={item.severity} compact />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                      <span>{item.country}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Duration: {item.reportedDuration}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.date}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {/* Middle Analytics Grid: Category Distribution + Most Affected Industries */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="glass-panel rounded-none p-5">
          <div className="mb-4">
            <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
              Disruption Category Distribution
            </h2>
            <p className="text-xs text-muted-foreground">
              Breakdown by event classification category
            </p>
          </div>
          {categoryDistribution.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-none border border-dashed border-black/20 bg-neutral-50 text-xs text-muted-foreground dark:border-white/20 dark:bg-[#141414]">
              No category distribution data available
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(10, 10, 10, 0.1)'}
                    vertical={false}
                  />
                  <XAxis dataKey="name" tick={{ fill: isDark ? '#a3a3a3' : '#525252', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: isDark ? '#a3a3a3' : '#525252', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Bar dataKey="count" fill={isDark ? '#ffffff' : '#0a0a0a'} radius={[0, 0, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="glass-panel rounded-none p-5">
          <div className="mb-4">
            <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
              Most Affected Industries
            </h2>
            <p className="text-xs text-muted-foreground">
              Industries linked to active disruption events
            </p>
          </div>
          {affectedIndustryRanking.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-none border border-dashed border-black/20 bg-neutral-50 text-xs text-muted-foreground dark:border-white/20 dark:bg-[#141414]">
              No affected industry records available
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={affectedIndustryRanking}
                  layout="vertical"
                  margin={{ top: 8, right: 16, left: 20, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(10, 10, 10, 0.1)'}
                    horizontal={false}
                  />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: isDark ? '#a3a3a3' : '#525252', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={140} tick={{ fill: isDark ? '#e5e5e5' : '#171717', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Bar dataKey="count" fill={isDark ? '#d4d4d4' : '#333333'} radius={[0, 0, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Split: Country-wise Risk + Recent NLP Analysis Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="glass-panel rounded-none p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
                Country-wise Risk Distribution
              </h2>
              <p className="text-xs text-muted-foreground">
                Disruption frequency and high-severity counts by country
              </p>
            </div>
            <Globe2 className="h-4 w-4 text-foreground" />
          </div>

          {countryRiskDistribution.length === 0 ? (
            <div className="rounded-none border border-dashed border-black/20 bg-neutral-50 p-6 text-center text-xs text-muted-foreground dark:border-white/20 dark:bg-[#141414]">
              No country-level disruption records available.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border font-mono text-[11px] text-muted-foreground">
                    <th className="pb-2.5 font-medium">Country</th>
                    <th className="pb-2.5 text-right font-medium">Disruptions</th>
                    <th className="pb-2.5 text-right font-medium">High / Critical</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {countryRiskDistribution.map((row) => (
                    <tr key={row.country} className="hover:bg-neutral-100 dark:hover:bg-[#1a1a1a]">
                      <td className="py-2.5 font-medium text-foreground">{row.country}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-foreground">
                        {row.count}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-red-700 dark:text-red-300">
                        {row.highSeverity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="glass-panel rounded-none p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
                Recent NLP Analysis Activity
              </h2>
              <p className="text-xs text-muted-foreground">
                Articles processed through POST /analyze in this workspace
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('news-nlp')}
              className="inline-flex items-center gap-1.5 border border-black/20 px-3 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
            >
              <FileSearch className="h-3.5 w-3.5" />
              <span>Analyze News</span>
            </button>
          </div>

          {nlpHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-none border border-dashed border-black/20 bg-neutral-50 p-6 text-center dark:border-white/20 dark:bg-[#141414]">
              <Clock className="h-5 w-5 text-muted-foreground" />
              <p className="mt-2 text-xs text-muted-foreground">
                No NLP news analyses run yet. Open NLP &amp; Predict to submit an article.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {nlpHistory.slice(0, 4).map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setActiveAnalysis(entry);
                    setActivePage('news-nlp');
                  }}
                  className="glass-inset block w-full rounded-none p-3 text-left transition-colors duration-150 hover:border-black/40 dark:hover:border-white/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-foreground">
                      {entry.disruptionExtraction.eventTypes.join(', ') || 'Unclassified Report'}
                    </span>
                    <StatusIndicator
                      label={entry.modelCompatibility.status}
                      compact
                    />
                  </div>
                  <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                    {entry.inputText}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                    <span>{entry.entityCount} entities</span>
                    <span aria-hidden="true">·</span>
                    <span>Duration: {entry.disruptionExtraction.reportedDuration}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(entry.analyzedAt).toLocaleString()}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

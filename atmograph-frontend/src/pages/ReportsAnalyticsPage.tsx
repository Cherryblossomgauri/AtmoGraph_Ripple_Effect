import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Info, Printer } from 'lucide-react';
import { UnavailableState } from '../components/UnavailableState';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';
import { downloadCsvFile } from '../utils/exportUtils';

export const ReportsAnalyticsPage: React.FC = () => {
  const {
    theme,
    graphData,
    graphError,
    disruptions,
    isSyntheticPreview,
    setSyntheticPreview,
    refreshBackendData,
  } = useAtmoGraphStore();

  const isDark = theme === 'dark';

  const chartTooltipStyle = useMemo(
    () => ({
      backgroundColor: isDark ? '#0d0d0d' : '#ffffff',
      borderColor: isDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(10, 10, 10, 0.2)',
      borderRadius: '0px',
      fontSize: '12px',
      color: isDark ? '#ffffff' : '#0a0a0a',
    }),
    [isDark]
  );

  const trendData = useMemo(() => {
    const byDate = new Map<string, number>();
    disruptions.forEach((d) => {
      const key = d.date && d.date !== 'Unknown' ? d.date : 'Undated';
      byDate.set(key, (byDate.get(key) ?? 0) + 1);
    });
    return Array.from(byDate.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [disruptions]);

  const industryImpactData = useMemo(() => {
    const nodeMap = new Map(graphData.nodes.map((n) => [n.id, n]));
    const counts = new Map<string, number>();
    disruptions.forEach((d) => {
      d.affectedNodeIds.forEach((id) => {
        const node = nodeMap.get(id);
        if (node?.category === 'Industry') {
          counts.set(node.label, (counts.get(node.label) ?? 0) + 1);
        }
      });
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [disruptions, graphData.nodes]);

  const countryDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    disruptions.forEach((d) => {
      counts.set(d.country || 'Unknown', (counts.get(d.country || 'Unknown') ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [disruptions]);

  const portAnalysis = useMemo(() => {
    const ports = graphData.nodes.filter((n) => n.category === 'Port');
    return ports.map((port) => {
      const incomingAffects = graphData.edges.filter(
        (e) => e.target === port.id && e.type.toUpperCase() === 'AFFECTS'
      ).length;
      const totalConnections = graphData.edges.filter(
        (e) => e.source === port.id || e.target === port.id
      ).length;
      return {
        name: port.label,
        disruptions: incomingAffects,
        dependencies: totalConnections,
      };
    });
  }, [graphData]);

  const routeAnalysis = useMemo(() => {
    const routes = graphData.nodes.filter((n) => n.category === 'ShippingRoute');
    return routes.map((route) => {
      const disruptionsLinked = graphData.edges.filter(
        (e) => e.target === route.id && e.type.toUpperCase() === 'AFFECTS'
      ).length;
      const connectedPorts = graphData.edges.filter(
        (e) =>
          e.source === route.id &&
          (e.type.toUpperCase() === 'FROM_PORT' || e.type.toUpperCase() === 'TO_PORT')
      ).length;
      return {
        name: route.label,
        disruptions: disruptionsLinked,
        portsLinked: connectedPorts,
      };
    });
  }, [graphData]);

  const industryDependencyMetrics = useMemo(() => {
    const industries = graphData.nodes.filter((n) => n.category === 'Industry');
    return industries.map((ind) => {
      const upstream = graphData.edges.filter(
        (e) => e.target === ind.id && e.type.toUpperCase() === 'SUPPLIES'
      ).length;
      const downstream = graphData.edges.filter(
        (e) => e.source === ind.id && e.type.toUpperCase() === 'SUPPLIES'
      ).length;
      return {
        id: ind.id,
        name: ind.label,
        upstreamSuppliers: upstream,
        downstreamDependents: downstream,
      };
    });
  }, [graphData]);

  const handleExportCsv = () => {
    downloadCsvFile(
      `atmograph-disruption-report-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Title', 'Category', 'Event Type', 'Country', 'Target', 'Severity', 'Status', 'Reported Duration', 'Date', 'Source'],
      disruptions.map((d) => [
        d.id,
        d.title,
        d.category,
        d.eventType,
        d.country,
        `${d.targetName} (${d.targetType})`,
        d.severity,
        d.status,
        d.reportedDuration,
        d.date,
        d.source,
      ])
    );
  };

  if (!isSyntheticPreview && graphError && disruptions.length === 0 && graphData.nodes.length === 0) {
    return (
      <UnavailableState
        title="Analytics Dataset Unavailable"
        description={graphError}
        endpointHint="Analytics charts aggregate nodes and disruption links returned by GET /graph and session NLP analyses."
        onRetry={() => void refreshBackendData()}
        onEnablePreview={() => setSyntheticPreview(true)}
        previewEnabled={isSyntheticPreview}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Export Toolbar */}
      <section className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-none px-5 py-4 no-print">
        <div>
          <h2 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Export Supply Chain Intelligence Report
          </h2>
          <p className="text-xs text-muted-foreground">
            Export monitored disruption records as CSV or print a formatted PDF summary
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={disruptions.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-none bg-primary px-3.5 py-2 text-xs font-mono font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-none border border-black/20 bg-white px-3.5 py-2 text-xs font-mono font-medium text-foreground hover:bg-black hover:text-white dark:border-white/20 dark:bg-[#111111] dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </section>

      {/* Top Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="glass-panel rounded-none p-5">
          <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Disruption Trends Over Time
          </h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Disruption count grouped by reported date
          </p>
          <div className="h-56 w-full">
            {trendData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                No dated disruptions available
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(10, 10, 10, 0.12)'}
                    vertical={false}
                  />
                  <XAxis dataKey="date" tick={{ fill: isDark ? '#9a9a9a' : '#5c5c5c', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: isDark ? '#9a9a9a' : '#5c5c5c', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Line type="monotone" dataKey="count" stroke={isDark ? '#ffffff' : '#0a0a0a'} strokeWidth={2} dot={{ r: 3.5, fill: isDark ? '#ffffff' : '#0a0a0a' }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="glass-panel rounded-none p-5">
          <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Country-wise Disruption Distribution
          </h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Frequency of disruption events across involved nations
          </p>
          <div className="h-56 w-full">
            {countryDistribution.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                No country records available
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={countryDistribution} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(10, 10, 10, 0.12)'}
                    vertical={false}
                  />
                  <XAxis dataKey="name" tick={{ fill: isDark ? '#9a9a9a' : '#5c5c5c', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: isDark ? '#9a9a9a' : '#5c5c5c', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Bar dataKey="count" fill={isDark ? '#ffffff' : '#0a0a0a'} radius={[0, 0, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Port & Route & Industry Dependency Analysis */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="glass-panel rounded-none p-5">
          <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Port Disruption Analysis
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">
            Direct disruption links and graph dependency degree per port
          </p>
          {portAnalysis.length === 0 ? (
            <p className="text-xs text-muted-foreground">No port nodes loaded.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border font-mono text-[11px] text-muted-foreground">
                <tr>
                  <th className="pb-2 font-medium">Port</th>
                  <th className="pb-2 text-right font-medium">Disruptions</th>
                  <th className="pb-2 text-right font-medium">Degree</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10 dark:divide-white/10">
                {portAnalysis.map((p) => (
                  <tr key={p.name}>
                    <td className="py-2 text-foreground">{p.name}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-red-700 dark:text-red-300">{p.disruptions}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-muted-foreground">{p.dependencies}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="glass-panel rounded-none p-5">
          <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Shipping Route Disruption Analysis
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">
            Active disruption edges and linked port endpoints
          </p>
          {routeAnalysis.length === 0 ? (
            <p className="text-xs text-muted-foreground">No shipping route nodes loaded.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border font-mono text-[11px] text-muted-foreground">
                <tr>
                  <th className="pb-2 font-medium">Route</th>
                  <th className="pb-2 text-right font-medium">Disruptions</th>
                  <th className="pb-2 text-right font-medium">Ports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10 dark:divide-white/10">
                {routeAnalysis.map((r) => (
                  <tr key={r.name}>
                    <td className="py-2 text-foreground">{r.name}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-red-700 dark:text-red-300">{r.disruptions}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-muted-foreground">{r.portsLinked}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="glass-panel rounded-none p-5">
          <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Industry Dependency Analysis
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">
            Upstream supplier count and downstream dependents via SUPPLIES
          </p>
          {industryDependencyMetrics.length === 0 ? (
            <p className="text-xs text-muted-foreground">No industry nodes loaded.</p>
          ) : (
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border font-mono text-[11px] text-muted-foreground">
                  <tr>
                    <th className="pb-2 font-medium">Industry</th>
                    <th className="pb-2 text-right font-medium">Upstream</th>
                    <th className="pb-2 text-right font-medium">Downstream</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {industryDependencyMetrics.map((ind) => (
                    <tr key={ind.id}>
                      <td className="py-2 text-foreground">{ind.name}</td>
                      <td className="py-2 text-right font-mono tabular-nums text-muted-foreground">{ind.upstreamSuppliers}</td>
                      <td className="py-2 text-right font-mono tabular-nums text-foreground">{ind.downstreamDependents}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Most Frequently Affected Industries + Experimental Model Evaluation Metrics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="glass-panel lg:col-span-6 rounded-none p-5">
          <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
            Most Frequently Affected Industries
          </h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Industries linked via AFFECTS relationships
          </p>
          <div className="h-52 w-full">
            {industryImpactData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                No industry disruption links available
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={industryImpactData} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(10, 10, 10, 0.12)'}
                    vertical={false}
                  />
                  <XAxis dataKey="name" tick={{ fill: isDark ? '#9a9a9a' : '#5c5c5c', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: isDark ? '#9a9a9a' : '#5c5c5c', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Bar dataKey="count" fill={isDark ? '#d4d4d4' : '#404040'} radius={[0, 0, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="glass-panel lg:col-span-6 rounded-none p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-medium tracking-[-0.02em] text-foreground font-display">
                Model Evaluation Metrics
              </h3>
              <p className="text-xs text-muted-foreground">
                Experimental synthetic benchmark status vs. validated real-world accuracy
              </p>
            </div>
          </div>

          <div className="rounded-none border border-amber-500/40 bg-amber-50/90 p-3.5 text-xs text-amber-950 leading-relaxed flex items-start gap-2.5 dark:bg-amber-950/45 dark:text-amber-100">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
            <span>
              <strong>Experimental-Data Disclaimer:</strong> AtmoGraph&apos;s current GNN pipeline is trained and evaluated on synthetic supply-chain datasets and synthetic disruption labels. Real-world empirical validation metrics are not available and are never claimed.
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">Real-World Accuracy</div>
              <div className="mt-1 font-mono font-medium text-foreground">Not Available</div>
            </div>
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">Evaluation Regime</div>
              <div className="mt-1 font-mono font-medium text-amber-800 dark:text-amber-200">Synthetic Benchmark Only</div>
            </div>
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">Backend Metrics Endpoint</div>
              <div className="mt-1 font-mono font-medium text-foreground">Not Exposed</div>
            </div>
            <div className="glass-inset rounded-none p-3">
              <div className="text-muted-foreground">NLP Pipeline Mode</div>
              <div className="mt-1 font-mono font-medium text-emerald-700 dark:text-emerald-300">Entity Resolution Active</div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

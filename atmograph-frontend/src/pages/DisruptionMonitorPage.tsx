import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Info, Search, Share2, X } from 'lucide-react';
import { StatusIndicator } from '../components/StatusBadge';
import { UnavailableState } from '../components/UnavailableState';
import { DISRUPTION_TAXONOMY } from '../constants/disruptionTaxonomy';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';

export const DisruptionMonitorPage: React.FC = () => {
  const {
    disruptions,
    selectedDisruptionId,
    setSelectedDisruptionId,
    openInGraphExplorer,
    isSyntheticPreview,
    setSyntheticPreview,
    refreshBackendData,
    graphError,
    newsEvents,
    newsEventsLoading,
    newsEventsError,
    refreshNewsEvents,
  } = useAtmoGraphStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [severityFilter, setSeverityFilter] = useState('All');
  const [targetTypeFilter, setTargetTypeFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('');
  const [showTaxonomy, setShowTaxonomy] = useState(false);

  const filterOptions = useMemo(() => {
    const countries = new Set<string>();
    const categories = new Set<string>();
    const severities = new Set<string>();
    const targetTypes = new Set<string>();

    disruptions.forEach((d) => {
      if (d.country) countries.add(d.country);
      if (d.category) categories.add(d.category);
      if (d.severity) severities.add(d.severity);
      if (d.targetType) targetTypes.add(d.targetType);
    });

    return {
      countries: ['All', ...Array.from(countries).sort()],
      categories: ['All', ...Array.from(categories).sort()],
      severities: ['All', ...Array.from(severities).sort()],
      targetTypes: ['All', ...Array.from(targetTypes).sort()],
    };
  }, [disruptions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return disruptions.filter((d) => {
      if (countryFilter !== 'All' && d.country !== countryFilter) return false;
      if (categoryFilter !== 'All' && d.category !== categoryFilter) return false;
      if (severityFilter !== 'All' && d.severity !== severityFilter) return false;
      if (targetTypeFilter !== 'All' && d.targetType !== targetTypeFilter) return false;
      if (dateFilter && !d.date.includes(dateFilter)) return false;
      if (q) {
        const hay = `${d.title} ${d.eventType} ${d.country} ${d.targetName} ${d.evidence}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    disruptions,
    searchQuery,
    countryFilter,
    categoryFilter,
    severityFilter,
    targetTypeFilter,
    dateFilter,
  ]);

  const selectedDisruption = useMemo(
    () => disruptions.find((d) => d.id === selectedDisruptionId) ?? null,
    [disruptions, selectedDisruptionId]
  );

  const inputCls =
    'w-full rounded-none border border-black/20 bg-white px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-black focus:outline-none dark:border-white/20 dark:bg-[#0d0d0d] dark:focus:border-white';

  return (
    <div className="space-y-6">
      {!isSyntheticPreview && graphError && disruptions.length === 0 && (
        <UnavailableState
          title="Live Disruption Feed Unavailable"
          description={graphError}
          endpointHint="Disruption records are derived from GET /graph Disruption nodes, GET /news/events (live news) and your NLP session."
          onRetry={() => void refreshBackendData()}
          onEnablePreview={() => setSyntheticPreview(true)}
          previewEnabled={isSyntheticPreview}
        />
      )}

      {!isSyntheticPreview && (
        <section className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-none p-3 text-xs">
          <span className="text-muted-foreground">
            {newsEventsError
              ? `Live news feed: ${newsEventsError}`
              : `Live news feed: ${newsEvents.filter((e) => e.status === 'scored').length} GNN-scored of ${newsEvents.length} ingested items (updated every 5 min)`}
          </span>
          <button
            type="button"
            onClick={() => void refreshNewsEvents()}
            disabled={newsEventsLoading}
            className="rounded-none border border-black/25 bg-transparent px-3 py-1.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-black hover:text-white disabled:opacity-50 dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101]"
          >
            {newsEventsLoading ? 'Refreshing…' : 'Refresh news'}
          </button>
        </section>
      )}

      {/* Search & Filters */}
      <section className="glass-panel rounded-none p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="disruption-search" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Search Disruptions
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                id="disruption-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, event type, target, evidence..."
                className={`${inputCls} pl-9`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-country" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Country
            </label>
            <select
              id="filter-country"
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className={inputCls}
            >
              {filterOptions.countries.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-category" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Category
            </label>
            <select
              id="filter-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={inputCls}
            >
              {filterOptions.categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-severity" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Severity
            </label>
            <select
              id="filter-severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className={inputCls}
            >
              {filterOptions.severities.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-target-type" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Target Type
            </label>
            <select
              id="filter-target-type"
              value={targetTypeFilter}
              onChange={(e) => setTargetTypeFilter(e.target.value)}
              className={inputCls}
            >
              {filterOptions.targetTypes.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <div className="flex items-center gap-3">
            <label htmlFor="filter-date" className="font-mono text-[11px] text-muted-foreground">
              Date filter:
            </label>
            <input
              id="filter-date"
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-none border border-black/20 bg-white px-2.5 py-1 font-mono text-xs text-foreground focus:border-black focus:outline-none dark:border-white/20 dark:bg-[#0d0d0d] dark:focus:border-white"
            />
            {(searchQuery || countryFilter !== 'All' || categoryFilter !== 'All' || severityFilter !== 'All' || targetTypeFilter !== 'All' || dateFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCountryFilter('All');
                  setCategoryFilter('All');
                  setSeverityFilter('All');
                  setTargetTypeFilter('All');
                  setDateFilter('');
                }}
                className="font-mono text-xs font-medium text-foreground underline hover:opacity-75"
              >
                Reset filters
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowTaxonomy((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-none border border-black/20 bg-transparent px-3 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101]"
          >
            <Info className="h-3.5 w-3.5" />
            <span>Disruption Taxonomy ({DISRUPTION_TAXONOMY.length} Domains)</span>
            {showTaxonomy ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </section>

      {/* Supported Event Taxonomy Reference */}
      {showTaxonomy && (
        <section className="glass-panel rounded-none p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
            <div>
              <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
                Event Classification Categories
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                These categories represent NLP event classification domains. Inclusion here does not imply that every event category is currently supported by the trained GNN model.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {DISRUPTION_TAXONOMY.map((group) => (
              <div
                key={group.id}
                className="glass-inset rounded-none p-3.5"
              >
                <h3 className="font-mono text-xs font-semibold text-foreground">{group.label}</h3>
                <p className="mt-1 text-[11px] text-muted-foreground">{group.description}</p>
                <ul className="mt-2.5 flex flex-wrap gap-x-2 gap-y-1 text-xs text-foreground">
                  {group.events.map((ev, idx) => (
                    <li key={ev} className="inline-flex items-center gap-2">
                      <span>{ev}</span>
                      {idx < group.events.length - 1 && (
                        <span className="text-muted-foreground" aria-hidden="true">·</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Table + Optional Detail Drawer */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          className={`${
            selectedDisruption ? 'xl:col-span-8' : 'xl:col-span-12'
          } glass-panel rounded-none overflow-hidden`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="text-lg font-medium tracking-tight text-foreground font-display">
              Monitored Events ({filtered.length})
            </h2>
            <span className="font-mono text-[11px] text-muted-foreground">
              Click any row to inspect disruption evidence and targets
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No disruptions match the active filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-neutral-100 font-mono text-[11px] text-muted-foreground dark:bg-[#171717]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Disruption</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium">Country</th>
                    <th className="px-4 py-3 font-medium">Target</th>
                    <th className="px-4 py-3 font-medium">Severity</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Reported Duration</th>
                    <th className="px-4 py-3 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {filtered.map((item) => {
                    const isSelected = item.id === selectedDisruption?.id;
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedDisruptionId(item.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-neutral-200/80 dark:bg-white/10'
                            : 'hover:bg-neutral-100 dark:hover:bg-[#191919]'
                        }`}
                      >
                        <td className="px-4 py-3 font-medium text-foreground">
                          <div>{item.title}</div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">{item.eventType}</div>
                        </td>
                        <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{item.category}</td>
                        <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">{item.country}</td>
                        <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300">
                          <div>{item.targetName}</div>
                          <div className="text-[11px] text-muted-foreground">{item.targetType}</div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusIndicator label={item.severity} compact />
                        </td>
                        <td className="px-4 py-3">
                          <StatusIndicator label={item.status} compact />
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                          {item.reportedDuration}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                          {item.date}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Detailed Disruption Panel */}
        {selectedDisruption && (
          <aside className="glass-panel xl:col-span-4 rounded-none p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <div className="text-[11px] font-mono text-muted-foreground">
                  ID: {selectedDisruption.id}
                </div>
                <h3 className="mt-1 text-base font-semibold text-foreground">
                  {selectedDisruption.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDisruptionId(null)}
                className="rounded-none p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                aria-label="Close disruption details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="glass-inset rounded-none p-3">
                <div className="text-muted-foreground">Severity</div>
                <div className="mt-1.5">
                  <StatusIndicator label={selectedDisruption.severity} compact />
                </div>
              </div>
              <div className="glass-inset rounded-none p-3">
                <div className="text-muted-foreground">Status</div>
                <div className="mt-1.5">
                  <StatusIndicator label={selectedDisruption.status} compact />
                </div>
              </div>
              <div className="glass-inset rounded-none p-3">
                <div className="text-muted-foreground">Reported Duration</div>
                <div className="mt-1 font-mono font-medium text-foreground tabular-nums">
                  {selectedDisruption.reportedDuration}
                </div>
              </div>
              <div className="glass-inset rounded-none p-3">
                <div className="text-muted-foreground">Reported Date</div>
                <div className="mt-1 font-mono font-medium text-foreground tabular-nums">
                  {selectedDisruption.date}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between border-b border-border py-1.5">
                <span className="text-muted-foreground">Event Classification</span>
                <span className="font-medium text-foreground">{selectedDisruption.eventType}</span>
              </div>
              <div className="flex justify-between border-b border-border py-1.5">
                <span className="text-muted-foreground">Country</span>
                <span className="font-medium text-foreground">{selectedDisruption.country}</span>
              </div>
              <div className="flex justify-between border-b border-border py-1.5">
                <span className="text-muted-foreground">Primary Target</span>
                <span className="font-medium text-foreground">
                  {selectedDisruption.targetName} ({selectedDisruption.targetType})
                </span>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-medium text-muted-foreground">Extracted Evidence</h4>
              <p className="glass-inset mt-1.5 rounded-none p-3 text-xs leading-relaxed text-foreground">
                {selectedDisruption.evidence || 'No text evidence recorded on this node.'}
              </p>
            </div>

            {selectedDisruption.affectedNodeIds.length > 0 && (
              <button
                type="button"
                onClick={() => openInGraphExplorer(selectedDisruption.affectedNodeIds)}
                className="flex w-full items-center justify-center gap-2 rounded-none bg-primary px-4 py-2 font-mono text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Inspect Affected Entities in Graph Explorer</span>
              </button>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};

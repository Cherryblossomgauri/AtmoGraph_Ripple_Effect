import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Search, Share2, X } from 'lucide-react';
import { UnavailableState } from '../components/UnavailableState';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';
import { GraphNode, NodeCategory } from '../types/atmograph';
import { getConnectedNeighbors } from '../utils/graphUtils';

const DIRECTORY_TABS: Array<{ id: NodeCategory; label: string }> = [
  { id: 'Country', label: 'Countries' },
  { id: 'Port', label: 'Ports' },
  { id: 'ShippingRoute', label: 'Shipping Routes' },
  { id: 'Industry', label: 'Industries' },
  { id: 'Disruption', label: 'Disruptions' },
];

export const EntitiesNetworkPage: React.FC = () => {
  const {
    graphData,
    graphError,
    isSyntheticPreview,
    setSyntheticPreview,
    refreshBackendData,
    openInGraphExplorer,
  } = useAtmoGraphStore();

  const [activeTab, setActiveTab] = useState<NodeCategory>('Country');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'connections' | 'id'>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);

  const degreeMap = useMemo(() => {
    const counts = new Map<string, number>();
    graphData.edges.forEach((e) => {
      counts.set(e.source, (counts.get(e.source) ?? 0) + 1);
      counts.set(e.target, (counts.get(e.target) ?? 0) + 1);
    });
    return counts;
  }, [graphData.edges]);

  const countsByCategory = useMemo(() => {
    const counts: Record<NodeCategory, number> = {
      Country: 0,
      Port: 0,
      ShippingRoute: 0,
      Industry: 0,
      Disruption: 0,
      Other: 0,
    };
    graphData.nodes.forEach((n) => {
      counts[n.category] = (counts[n.category] ?? 0) + 1;
    });
    return counts;
  }, [graphData.nodes]);

  const filteredEntities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = graphData.nodes.filter((n) => {
      if (n.category !== activeTab) return false;
      if (!q) return true;
      const propValues = Object.values(n.properties).map(String).join(' ').toLowerCase();
      return (
        n.label.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q) ||
        propValues.includes(q)
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.label.localeCompare(b.label);
      else if (sortBy === 'id') cmp = a.id.localeCompare(b.id);
      else cmp = (degreeMap.get(a.id) ?? 0) - (degreeMap.get(b.id) ?? 0);
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [graphData.nodes, activeTab, searchQuery, sortBy, sortAsc, degreeMap]);

  const selectedEntity: GraphNode | null = useMemo(
    () => graphData.nodes.find((n) => n.id === selectedEntityId) ?? null,
    [graphData.nodes, selectedEntityId]
  );

  const selectedNeighbors = useMemo(() => {
    if (!selectedEntity) return [];
    return getConnectedNeighbors(graphData, selectedEntity.id);
  }, [graphData, selectedEntity]);

  if (!isSyntheticPreview && graphError && graphData.nodes.length === 0) {
    return (
      <UnavailableState
        title="Entity Directory Unavailable"
        description={graphError}
        endpointHint="Entities are populated strictly from Neo4j nodes returned by GET /graph."
        onRetry={() => void refreshBackendData()}
        onEnablePreview={() => setSyntheticPreview(true)}
        previewEnabled={isSyntheticPreview}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Directory Tabs + Search/Sort Controls */}
      <section className="glass-panel rounded-none p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Entity directories">
          {DIRECTORY_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSelectedEntityId(null);
                }}
                className={`inline-flex items-center gap-2 rounded-none border px-3.5 py-2 text-xs font-mono font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground font-semibold'
                    : 'border-black/20 bg-white text-muted-foreground hover:border-black hover:text-foreground dark:border-white/20 dark:bg-[#111111] dark:hover:border-white dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] opacity-80 tabular-nums">
                  {countsByCategory[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${DIRECTORY_TABS.find((t) => t.id === activeTab)?.label ?? 'entities'} by name, ID, or property...`}
              aria-label="Search entities"
              className="w-full rounded-none border border-black/20 bg-white py-2 pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none dark:border-white/20 dark:bg-[#0b0b0b]"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="entity-sort" className="text-xs font-mono text-muted-foreground">
              Sort:
            </label>
            <select
              id="entity-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'name' | 'connections' | 'id')}
              className="rounded-none border border-black/20 bg-white px-2.5 py-2 text-xs font-mono text-foreground focus:border-primary focus:outline-none dark:border-white/20 dark:bg-[#0b0b0b]"
            >
              <option value="name">Name</option>
              <option value="connections">Graph Connections</option>
              <option value="id">Entity ID</option>
            </select>
            <button
              type="button"
              onClick={() => setSortAsc((v) => !v)}
              aria-label="Toggle sort order"
              className="inline-flex items-center gap-1 rounded-none border border-black/20 bg-white px-2.5 py-2 text-xs font-mono text-foreground hover:bg-black hover:text-white dark:border-white/20 dark:bg-[#111111] dark:text-white dark:hover:bg-white dark:hover:text-[#010101]"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{sortAsc ? 'Asc' : 'Desc'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Entity Table + Slide-over Details */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          className={`${
            selectedEntity ? 'xl:col-span-7' : 'xl:col-span-12'
          } glass-panel rounded-none overflow-hidden`}
        >
          {filteredEntities.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No {DIRECTORY_TABS.find((t) => t.id === activeTab)?.label.toLowerCase()} found in the current graph payload.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-black/[0.03] font-mono text-[11px] text-muted-foreground dark:bg-white/[0.04]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Entity Name</th>
                    <th className="px-4 py-3 font-medium">Entity ID</th>
                    <th className="px-4 py-3 font-medium">Key Properties</th>
                    <th className="px-4 py-3 text-right font-medium">Connections</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {filteredEntities.map((entity) => {
                    const propSummary = Object.entries(entity.properties)
                      .filter(([k]) => !['name', 'title', 'id'].includes(k))
                      .slice(0, 3)
                      .map(([k, v]) => `${k}: ${v === null ? 'Unknown' : String(v)}`)
                      .join(' · ');

                    return (
                      <tr
                        key={entity.id}
                        onClick={() => setSelectedEntityId(entity.id)}
                        className={`cursor-pointer transition-colors ${
                          entity.id === selectedEntity?.id
                            ? 'bg-black/[0.06] dark:bg-white/[0.08]'
                            : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <td className="px-4 py-3 font-medium text-foreground">
                          {entity.label}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-foreground/80">
                          {entity.id}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground truncate max-w-xs">
                          {propSummary || 'No extra properties'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-foreground">
                          {degreeMap.get(entity.id) ?? 0}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedEntity && (
          <aside className="glass-panel xl:col-span-5 rounded-none p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <div className="text-[11px] font-mono text-muted-foreground">
                  {selectedEntity.category} · {selectedEntity.id}
                </div>
                <h2 className="mt-1 text-base font-medium tracking-[-0.02em] text-foreground font-display">
                  {selectedEntity.label}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntityId(null)}
                className="rounded-none p-1 text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                aria-label="Close entity details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <h3 className="text-xs font-mono font-medium text-muted-foreground">Stored Properties</h3>
              <dl className="glass-inset mt-2 divide-y divide-border rounded-none text-xs">
                {Object.entries(selectedEntity.properties).map(([k, v]) => (
                  <div key={k} className="flex items-start justify-between gap-3 px-3 py-2">
                    <dt className="font-mono text-[11px] text-muted-foreground">{k}</dt>
                    <dd className="text-right text-foreground break-words">
                      {v === null || v === undefined ? 'Unknown' : String(v)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div>
              <h3 className="text-xs font-mono font-medium text-muted-foreground">
                Related Entities &amp; Graph Connections ({selectedNeighbors.length})
              </h3>
              {selectedNeighbors.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  No relationships found in current graph payload.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 max-h-64 overflow-y-auto">
                  {selectedNeighbors.map(({ edge, direction, neighbor }) => (
                    <li key={edge.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (DIRECTORY_TABS.some((t) => t.id === neighbor.category)) {
                            setActiveTab(neighbor.category);
                          }
                          setSelectedEntityId(neighbor.id);
                        }}
                        className="glass-inset flex w-full items-center justify-between rounded-none px-3 py-2 text-left text-xs transition-all hover:border-primary"
                      >
                        <div>
                          <div className="font-medium text-foreground">{neighbor.label}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {direction === 'outgoing' ? `—[${edge.type}]→` : `←[${edge.type}]—`} {neighbor.category}
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="button"
              onClick={() => openInGraphExplorer([selectedEntity.id])}
              className="flex w-full items-center justify-center gap-2 rounded-none bg-primary px-4 py-2.5 text-xs font-mono font-semibold text-primary-foreground hover:opacity-90"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Focus Node in Supply Chain Graph Explorer</span>
            </button>
          </aside>
        )}
      </div>
    </div>
  );
};

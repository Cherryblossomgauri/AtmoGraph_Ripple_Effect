import React, { useMemo, useRef, useState } from 'react';
import {
  Lock,
  Maximize2,
  RotateCcw,
  Search,
  Unlock,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { IndeterminateBar, Spinner } from '@/components/ui/xevrion-loader-set';
import { CytoscapeGraph, CytoscapeGraphHandle } from '../components/CytoscapeGraph';
import { RiskWorldMap } from '../components/RiskWorldMap';
import { UnavailableState } from '../components/UnavailableState';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';
import { GraphEdge, GraphNode, NodeCategory } from '../types/atmograph';
import { filterGraphData, getConnectedNeighbors } from '../utils/graphUtils';

const CATEGORY_META: Array<{ id: NodeCategory; label: string; dotClass: string }> = [
  { id: 'Country', label: 'Countries', dotClass: 'bg-neutral-900 dark:bg-white' },
  { id: 'Port', label: 'Ports', dotClass: 'bg-neutral-600 dark:bg-neutral-300' },
  { id: 'ShippingRoute', label: 'Shipping Routes', dotClass: 'bg-neutral-500 dark:bg-neutral-400' },
  { id: 'Industry', label: 'Industries', dotClass: 'bg-neutral-700 dark:bg-neutral-200' },
  { id: 'Disruption', label: 'Disruptions', dotClass: 'bg-red-600 dark:bg-red-500' },
];

export const GraphExplorerPage: React.FC = () => {
  const {
    graphData,
    disruptions,
    graphLoading,
    graphError,
    focusedGraphNodeIds,
    selectedGraphNodeId,
    setSelectedGraphNodeId,
    isSyntheticPreview,
    setSyntheticPreview,
    refreshBackendData,
  } = useAtmoGraphStore();

  const graphRef = useRef<CytoscapeGraphHandle | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<NodeCategory[]>([]);
  const [selectedRelationship, setSelectedRelationship] = useState<string>('ALL');
  const [focusNodeId, setFocusNodeId] = useState<string>('');
  const [selectedEdge, setSelectedEdge] = useState<GraphEdge | null>(null);
  const [layoutMode, setLayoutMode] = useState<'cose' | 'breadthfirst' | 'circle'>('cose');
  const [wheelZoomEnabled, setWheelZoomEnabled] = useState(false);

  const availableRelTypes = useMemo(() => {
    const set = new Set<string>();
    graphData.edges.forEach((e) => set.add(e.type));
    return Array.from(set).sort();
  }, [graphData.edges]);

  const focusCandidates = useMemo(() => {
    return graphData.nodes
      .filter((n) => n.category === 'Country' || n.category === 'Industry')
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [graphData.nodes]);

  const filteredGraph = useMemo(() => {
    return filterGraphData(graphData, {
      searchQuery,
      nodeCategories: selectedCategories,
      relationshipTypes: selectedRelationship === 'ALL' ? [] : [selectedRelationship],
      focusNodeId: focusNodeId || null,
    });
  }, [graphData, searchQuery, selectedCategories, selectedRelationship, focusNodeId]);

  const selectedNode: GraphNode | null = useMemo(() => {
    if (!selectedGraphNodeId) return null;
    return graphData.nodes.find((n) => n.id === selectedGraphNodeId) ?? null;
  }, [graphData.nodes, selectedGraphNodeId]);

  const neighbors = useMemo(() => {
    if (!selectedNode) return [];
    return getConnectedNeighbors(graphData, selectedNode.id);
  }, [graphData, selectedNode]);

  const toggleCategory = (cat: NodeCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleResetView = () => {
    setSearchQuery('');
    setSelectedCategories([]);
    setSelectedRelationship('ALL');
    setFocusNodeId('');
    setSelectedGraphNodeId(null);
    setSelectedEdge(null);
    graphRef.current?.resetView();
  };

  const inputCls =
    'w-full rounded-none border border-black/20 bg-white px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-black focus:outline-none dark:border-white/20 dark:bg-[#0d0d0d] dark:focus:border-white';

  const iconBtnCls =
    'rounded-none border border-black/20 bg-transparent p-1.5 text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101]';

  if (!isSyntheticPreview && graphError && graphData.nodes.length === 0) {
    return (
      <UnavailableState
        title="Supply Chain Graph Unavailable"
        description={graphError}
        endpointHint="Endpoint required: GET /graph"
        onRetry={() => void refreshBackendData()}
        onEnablePreview={() => setSyntheticPreview(true)}
        previewEnabled={isSyntheticPreview}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Controls Toolbar */}
      <section className="glass-panel rounded-none p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <label htmlFor="graph-search" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Search Graph Nodes
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                id="graph-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Node name or ID..."
                className={`${inputCls} pl-9`}
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="graph-rel-filter" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Relationship Type
            </label>
            <select
              id="graph-rel-filter"
              value={selectedRelationship}
              onChange={(e) => setSelectedRelationship(e.target.value)}
              className={inputCls}
            >
              <option value="ALL">All Relationships ({graphData.edges.length})</option>
              {availableRelTypes.map((rel) => (
                <option key={rel} value={rel}>{rel}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="graph-focus-select" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Focus Country / Industry
            </label>
            <select
              id="graph-focus-select"
              value={focusNodeId}
              onChange={(e) => {
                setFocusNodeId(e.target.value);
                setSelectedGraphNodeId(e.target.value || null);
              }}
              className={inputCls}
            >
              <option value="">Full Network</option>
              {focusCandidates.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label} ({n.category})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="graph-layout-select" className="mb-1 block font-mono text-[11px] font-medium text-muted-foreground">
              Layout
            </label>
            <select
              id="graph-layout-select"
              value={layoutMode}
              onChange={(e) => {
                const mode = e.target.value as 'cose' | 'breadthfirst' | 'circle';
                setLayoutMode(mode);
                graphRef.current?.relayout(mode);
              }}
              className={inputCls}
            >
              <option value="cose">Force-Directed</option>
              <option value="breadthfirst">Hierarchical</option>
              <option value="circle">Radial Circle</option>
            </select>
          </div>
        </div>

        {/* Category Filter Buttons & Canvas Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by node type">
            {CATEGORY_META.map((cat) => {
              const active = selectedCategories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleCategory(cat.id)}
                  className={`inline-flex items-center gap-1.5 rounded-none border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-black/20 bg-transparent text-muted-foreground hover:border-black hover:text-foreground dark:border-white/20 dark:hover:border-white dark:hover:text-white'
                  }`}
                >
                  <span className={`h-2 w-2 ${cat.dotClass}`} aria-hidden="true" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
              Showing {filteredGraph.nodes.length} nodes · {filteredGraph.edges.length} edges
            </span>
            <button
              type="button"
              onClick={() => setWheelZoomEnabled((v) => !v)}
              aria-pressed={wheelZoomEnabled}
              title={wheelZoomEnabled ? 'Lock mouse wheel so page scrolls normally' : 'Unlock mouse wheel zoom on Neo4j graph'}
              className="inline-flex items-center gap-1 rounded-none border border-black/20 bg-transparent px-2.5 py-1.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
            >
              {wheelZoomEnabled ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              <span>{wheelZoomEnabled ? 'Scroll Zoom: On' : 'Scroll Safe'}</span>
            </button>
            <button
              type="button"
              onClick={() => graphRef.current?.zoomIn()}
              aria-label="Zoom in graph"
              className={iconBtnCls}
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => graphRef.current?.zoomOut()}
              aria-label="Zoom out graph"
              className={iconBtnCls}
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => graphRef.current?.resetView()}
              aria-label="Fit graph to view"
              className={iconBtnCls}
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex items-center gap-1 rounded-none border border-black/20 bg-transparent px-2.5 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-black hover:text-white dark:border-white/25 dark:hover:bg-white dark:hover:text-[#010101] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </section>

      {/* Dual View: Real Glassmorphism Geographic Map alongside Neo4j Knowledge Graph + Inspector */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        {/* Left: Real Geographic Map (Glassmorphism Style) */}
        <div
          className={
            selectedNode || selectedEdge
              ? 'lg:col-span-6 xl:col-span-5'
              : 'lg:col-span-6'
          }
        >
          <RiskWorldMap
            graphData={filteredGraph}
            disruptions={disruptions}
            selectedNodeId={selectedGraphNodeId}
            highlightedNodeIds={focusedGraphNodeIds}
            onSelectNode={(nodeId) => {
              setSelectedEdge(null);
              setSelectedGraphNodeId(nodeId);
            }}
            heightClassName="h-[460px]"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
            <span>Glassmorphism Geo-Projection · 5 Project Countries</span>
            <span>Click country, port, or route to sync Neo4j inspector</span>
          </div>
        </div>

        {/* Right: Neo4j Style Knowledge Graph Topology */}
        <div
          className={
            selectedNode || selectedEdge
              ? 'lg:col-span-6 xl:col-span-4'
              : 'lg:col-span-6'
          }
        >
          <div className="relative flex flex-col">
            <div className="flex min-h-[42px] items-center justify-between gap-2 border border-b-0 border-black/15 bg-white/80 px-3.5 py-2 backdrop-blur-md font-mono text-[11px] text-muted-foreground dark:border-white/20 dark:bg-[#111111]/85">
              <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                Neo4j Knowledge Graph ({filteredGraph.nodes.length} nodes · {filteredGraph.edges.length} edges)
              </span>
              <span className="shrink-0 whitespace-nowrap">
                {wheelZoomEnabled ? 'Wheel zoom unlocked' : 'Page scroll safe'}
              </span>
            </div>

            <div className="relative">
              {graphLoading && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-none bg-white/85 backdrop-blur-sm text-xs text-foreground dark:bg-[#090909]/85">
                  <Spinner label="Loading Neo4j graph topology" className="text-primary" />
                  <IndeterminateBar className="w-32 text-primary" label="Loading nodes" />
                  <span>Loading Neo4j graph topology...</span>
                </div>
              )}
              <CytoscapeGraph
                ref={graphRef}
                graph={filteredGraph}
                selectedNodeId={selectedGraphNodeId}
                selectedEdgeId={selectedEdge?.id ?? null}
                highlightedNodeIds={focusedGraphNodeIds}
                wheelZoomEnabled={wheelZoomEnabled}
                onSelectNode={(node) => setSelectedGraphNodeId(node?.id ?? null)}
                onSelectEdge={(edge) => setSelectedEdge(edge)}
                heightClassName="h-[460px]"
              />
            </div>

            {/* Shape Legend */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
              <div className="flex flex-wrap items-center gap-3">
                <span>Hexagon: Country</span>
                <span>Diamond: Port</span>
                <span>Rect: Route</span>
                <span>Circle: Industry</span>
                <span>Triangle: Disruption</span>
              </div>
              <span>Drag nodes · Click to inspect</span>
            </div>
          </div>
        </div>

        {/* Right-Side Inspector Panel */}
        {(selectedNode || selectedEdge) && (
          <aside className="glass-panel lg:col-span-12 xl:col-span-3 rounded-none p-5 space-y-4 max-h-[520px] overflow-y-auto">
            {selectedNode ? (
              <>
                <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
                  <div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      {selectedNode.category} · {selectedNode.id}
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-foreground font-display">
                      {selectedNode.label}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedGraphNodeId(null)}
                    className="rounded-none p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    aria-label="Close node panel"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div>
                  <h3 className="font-mono text-[11px] font-medium text-muted-foreground">Node Properties</h3>
                  <dl className="glass-inset mt-2 divide-y divide-border rounded-none text-xs">
                    {Object.entries(selectedNode.properties).map(([key, val]) => (
                      <div key={key} className="flex items-start justify-between gap-3 px-3 py-2">
                        <dt className="font-mono text-[11px] text-muted-foreground">{key}</dt>
                        <dd className="text-right text-foreground break-words max-w-[60%]">
                          {val === null || val === undefined ? 'Unknown' : String(val)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div>
                  <h3 className="font-mono text-[11px] font-medium text-muted-foreground">
                    Connected Entities ({neighbors.length})
                  </h3>
                  {neighbors.length === 0 ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      No relationships connected to this node.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {neighbors.map(({ edge, direction, neighbor }) => (
                        <li key={edge.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedGraphNodeId(neighbor.id)}
                            className="glass-inset flex w-full items-center justify-between gap-2 rounded-none px-3 py-2 text-left text-xs transition-colors hover:border-black/40 dark:hover:border-white/40"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-foreground">
                                {neighbor.label}
                              </div>
                              <div className="text-[11px] font-mono text-muted-foreground">
                                {direction === 'outgoing' ? `—[${edge.type}]→` : `←[${edge.type}]—`} {neighbor.category}
                              </div>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            ) : selectedEdge ? (
              <>
                <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
                  <div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      Relationship · {selectedEdge.id}
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-foreground font-display">
                      {selectedEdge.type}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEdge(null)}
                    className="rounded-none p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    aria-label="Close relationship panel"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="glass-inset rounded-none p-3">
                    <div className="text-muted-foreground">Source Node</div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEdge(null);
                        setSelectedGraphNodeId(selectedEdge.source);
                      }}
                      className="mt-1 font-mono text-foreground underline hover:opacity-75"
                    >
                      {graphData.nodes.find((n) => n.id === selectedEdge.source)?.label ??
                        selectedEdge.source}
                    </button>
                  </div>
                  <div className="glass-inset rounded-none p-3">
                    <div className="text-muted-foreground">Target Node</div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEdge(null);
                        setSelectedGraphNodeId(selectedEdge.target);
                      }}
                      className="mt-1 font-mono text-foreground underline hover:opacity-75"
                    >
                      {graphData.nodes.find((n) => n.id === selectedEdge.target)?.label ??
                        selectedEdge.target}
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </aside>
        )}
      </div>
    </div>
  );
};

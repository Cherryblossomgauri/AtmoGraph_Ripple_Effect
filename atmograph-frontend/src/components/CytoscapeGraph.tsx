import React, { useEffect, useImperativeHandle, useRef } from 'react';
import cytoscape, { Core } from 'cytoscape';
import { useAtmoGraphStore } from '../hooks/useAtmoGraphStore';
import { GraphData, GraphEdge, GraphNode } from '../types/atmograph';

export interface CytoscapeGraphHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  relayout: (name: 'cose' | 'breadthfirst' | 'circle') => void;
}

interface CytoscapeGraphProps {
  graph: GraphData;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  highlightedNodeIds?: string[];
  wheelZoomEnabled?: boolean;
  onSelectNode: (node: GraphNode | null) => void;
  onSelectEdge: (edge: GraphEdge | null) => void;
  heightClassName?: string;
}

const DARK_NODE_COLORS: Record<string, { bg: string; border: string; shape: string }> = {
  Country: { bg: '#181818', border: '#ffffff', shape: 'hexagon' },
  Port: { bg: '#1c1c1c', border: '#d4d4d4', shape: 'diamond' },
  ShippingRoute: { bg: '#202020', border: '#a3a3a3', shape: 'rectangle' },
  Industry: { bg: '#181818', border: '#e5e5e5', shape: 'ellipse' },
  Disruption: { bg: '#2c1212', border: '#ef4444', shape: 'triangle' },
  Other: { bg: '#171717', border: '#737373', shape: 'rectangle' },
};

const LIGHT_NODE_COLORS: Record<string, { bg: string; border: string; shape: string }> = {
  Country: { bg: '#ffffff', border: '#0a0a0a', shape: 'hexagon' },
  Port: { bg: '#f4f4f4', border: '#262626', shape: 'diamond' },
  ShippingRoute: { bg: '#ededed', border: '#525252', shape: 'rectangle' },
  Industry: { bg: '#ffffff', border: '#404040', shape: 'ellipse' },
  Disruption: { bg: '#fef2f2', border: '#dc2626', shape: 'triangle' },
  Other: { bg: '#f5f5f5', border: '#737373', shape: 'rectangle' },
};

export const CytoscapeGraph = React.forwardRef<CytoscapeGraphHandle, CytoscapeGraphProps>(
  (
    {
      graph,
      selectedNodeId,
      selectedEdgeId,
      highlightedNodeIds = [],
      wheelZoomEnabled = false,
      onSelectNode,
      onSelectEdge,
      heightClassName = 'h-[560px]',
    },
    ref
  ) => {
    const { theme } = useAtmoGraphStore();
    const isDark = theme === 'dark';

    const containerRef = useRef<HTMLDivElement | null>(null);
    const cyRef = useRef<Core | null>(null);
    const nodeMapRef = useRef<Map<string, GraphNode>>(new Map());
    const edgeMapRef = useRef<Map<string, GraphEdge>>(new Map());
    const callbacksRef = useRef({ onSelectNode, onSelectEdge });

    callbacksRef.current = { onSelectNode, onSelectEdge };

    useImperativeHandle(ref, () => ({
      zoomIn: () => {
        const cy = cyRef.current;
        if (!cy) return;
        cy.zoom({
          level: Math.min(cy.zoom() * 1.25, 3),
          renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
        });
      },
      zoomOut: () => {
        const cy = cyRef.current;
        if (!cy) return;
        cy.zoom({
          level: Math.max(cy.zoom() * 0.8, 0.25),
          renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
        });
      },
      resetView: () => {
        const cy = cyRef.current;
        if (!cy) return;
        cy.fit(undefined, 36);
      },
      relayout: (name) => {
        const cy = cyRef.current;
        if (!cy || cy.nodes().length === 0) return;
        cy.layout({
          name,
          animate: false,
          padding: 44,
          ...(name === 'cose'
            ? { nodeRepulsion: () => 22000, idealEdgeLength: () => 145, nodeOverlap: 24 }
            : {}),
        }).run();
      },
    }));

    useEffect(() => {
      if (!containerRef.current) return;

      const palette = isDark ? DARK_NODE_COLORS : LIGHT_NODE_COLORS;

      nodeMapRef.current = new Map(graph.nodes.map((n) => [n.id, n]));
      edgeMapRef.current = new Map(graph.edges.map((e) => [e.id, e]));

      const elements = [
        ...graph.nodes.map((n) => ({
          data: {
            id: n.id,
            label: n.label,
            category: n.category,
          },
        })),
        ...graph.edges.map((e) => ({
          data: {
            id: e.id,
            source: e.source,
            target: e.target,
            label: e.type,
          },
        })),
      ];

      const cy = cytoscape({
        container: containerRef.current,
        elements,
        minZoom: 0.2,
        maxZoom: 3,
        userZoomingEnabled: wheelZoomEnabled,
        style: [
          {
            selector: 'node',
            style: {
              'background-color': (ele) =>
                (palette[ele.data('category')] ?? palette.Other).bg,
              'border-color': (ele) =>
                (palette[ele.data('category')] ?? palette.Other).border,
              'border-width': 2,
              shape: (ele) =>
                (palette[ele.data('category')] ?? palette.Other).shape as cytoscape.Css.NodeShape,
              label: 'data(label)',
              color: isDark ? '#ffffff' : '#0a0a0a',
              'font-family': 'DM Sans, system-ui, sans-serif',
              'font-size': '11px',
              'font-weight': 600,
              'text-valign': 'bottom',
              'text-margin-y': 6,
              'text-background-color': isDark ? '#090909' : '#f7f7f7',
              'text-background-opacity': 0.94,
              'text-background-padding': '2px',
              'text-background-shape': 'rectangle',
              'text-max-width': '110px',
              'text-wrap': 'ellipsis',
              width: 34,
              height: 34,
            },
          },
          {
            selector: 'edge',
            style: {
              width: 1.4,
              'line-color': isDark ? '#3f3f46' : '#a3a3a3',
              'target-arrow-color': isDark ? '#a1a1aa' : '#525252',
              'target-arrow-shape': 'triangle',
              'arrow-scale': 0.85,
              'curve-style': 'bezier',
              label: 'data(label)',
              color: isDark ? '#a3a3a3' : '#404040',
              'font-family': 'JetBrains Mono, monospace',
              'font-size': '9px',
              'text-rotation': 'autorotate',
              'text-background-color': isDark ? '#090909' : '#f7f7f7',
              'text-background-opacity': 0.92,
              'text-background-padding': '2px',
            },
          },
          {
            selector: 'edge[label = "AFFECTS"]',
            style: {
              'line-color': isDark ? '#ef4444' : '#dc2626',
              'target-arrow-color': isDark ? '#ef4444' : '#dc2626',
              'line-style': 'dashed',
              width: 2,
            },
          },
          {
            selector: 'node.highlighted',
            style: {
              'border-color': '#f59e0b',
              'border-width': 3.5,
              width: 42,
              height: 42,
            },
          },
          {
            selector: 'node.selected-node',
            style: {
              'border-color': isDark ? '#ffffff' : '#0a0a0a',
              'border-width': 3.5,
              width: 44,
              height: 44,
            },
          },
          {
            selector: 'edge.selected-edge',
            style: {
              'line-color': isDark ? '#ffffff' : '#0a0a0a',
              'target-arrow-color': isDark ? '#ffffff' : '#0a0a0a',
              width: 2.8,
            },
          },
          {
            selector: '.dimmed',
            style: {
              opacity: 0.25,
            },
          },
        ],
        layout:
          elements.length > 0
            ? {
                name: 'cose',
                animate: false,
                padding: 44,
                nodeRepulsion: () => 22000,
                idealEdgeLength: () => 145,
                nodeOverlap: 24,
              }
            : { name: 'preset' },
      });

      cy.on('tap', 'node', (evt) => {
        const id = evt.target.id();
        const node = nodeMapRef.current.get(id) ?? null;
        callbacksRef.current.onSelectEdge(null);
        callbacksRef.current.onSelectNode(node);
      });

      cy.on('tap', 'edge', (evt) => {
        const id = evt.target.id();
        const edge = edgeMapRef.current.get(id) ?? null;
        callbacksRef.current.onSelectNode(null);
        callbacksRef.current.onSelectEdge(edge);
      });

      cy.on('tap', (evt) => {
        if (evt.target === cy) {
          callbacksRef.current.onSelectNode(null);
          callbacksRef.current.onSelectEdge(null);
        }
      });

      cyRef.current = cy;

      const observer = new ResizeObserver(() => {
        if (cyRef.current) {
          cyRef.current.resize();
        }
      });
      observer.observe(containerRef.current);

      return () => {
        observer.disconnect();
        cy.destroy();
        cyRef.current = null;
      };
    }, [graph, isDark]);

    useEffect(() => {
      if (cyRef.current) {
        cyRef.current.userZoomingEnabled(wheelZoomEnabled);
      }
    }, [wheelZoomEnabled]);

    // Sync selection and highlight classes without re-running layout
    useEffect(() => {
      const cy = cyRef.current;
      if (!cy) return;

      cy.elements().removeClass('highlighted selected-node selected-edge dimmed');

      const highlightSet = new Set(highlightedNodeIds);
      if (highlightSet.size > 0) {
        cy.nodes().forEach((n) => {
          if (highlightSet.has(n.id())) {
            n.addClass('highlighted');
          }
        });
      }

      if (selectedNodeId) {
        const target = cy.getElementById(selectedNodeId);
        if (target.length > 0) {
          const neighborhood = target.closedNeighborhood().union(cy.nodes('.highlighted'));
          cy.elements().not(neighborhood).addClass('dimmed');
          target.addClass('selected-node');
        }
      } else if (selectedEdgeId) {
        const edge = cy.getElementById(selectedEdgeId);
        if (edge.length > 0) {
          const endpoints = edge.connectedNodes().union(edge);
          cy.elements().not(endpoints).addClass('dimmed');
          edge.addClass('selected-edge');
        }
      }
    }, [selectedNodeId, selectedEdgeId, highlightedNodeIds]);

    return (
      <div
        ref={containerRef}
        data-testid="graph-canvas"
        className={`w-full rounded-none border border-black/15 bg-[#f7f7f7] dark:border-white/15 dark:bg-[#090909] ${heightClassName}`}
      />
    );
  }
);

CytoscapeGraph.displayName = 'CytoscapeGraph';

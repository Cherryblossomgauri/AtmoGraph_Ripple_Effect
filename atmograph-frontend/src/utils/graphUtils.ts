import {
  DisruptionRecord,
  GraphData,
  GraphEdge,
  GraphNode,
  GraphSchema,
  GraphStats,
  NodeCategory,
  NewsEventRecord,
} from '../types/atmograph';
import { normalizeDurationValue, normalizeSeverityValue } from './nlpNormalizer';

export function inferNodeCategory(rawLabels: string[], properties?: Record<string, unknown>): NodeCategory {
  const labelsJoined = rawLabels.join(' ').toLowerCase();
  if (labelsJoined) {
    if (labelsJoined.includes('disruption') || labelsJoined.includes('event') || labelsJoined.includes('incident')) {
      return 'Disruption';
    }
    if (labelsJoined.includes('route') || labelsJoined.includes('shipping')) return 'ShippingRoute';
    if (labelsJoined.includes('country') || labelsJoined.includes('nation')) return 'Country';
    if (labelsJoined.includes('port') || labelsJoined.includes('harbor')) return 'Port';
    if (labelsJoined.includes('industry') || labelsJoined.includes('sector')) return 'Industry';
  }

  const propsJoined = [
    typeof properties?.label === 'string' ? properties.label : '',
    typeof properties?.type === 'string' ? properties.type : '',
    typeof properties?.category === 'string' ? properties.category : '',
  ]
    .join(' ')
    .toLowerCase();

  if (propsJoined.includes('disruption') || propsJoined.includes('event') || propsJoined.includes('incident')) {
    return 'Disruption';
  }
  if (propsJoined.includes('route') || propsJoined.includes('shipping')) return 'ShippingRoute';
  if (propsJoined.includes('country') || propsJoined.includes('nation')) return 'Country';
  if (propsJoined.includes('port') || propsJoined.includes('harbor')) return 'Port';
  if (propsJoined.includes('industry') || propsJoined.includes('sector')) return 'Industry';
  return 'Other';
}

export function normalizeGraphPayload(raw: unknown): GraphData {
  if (!raw || typeof raw !== 'object') {
    return { nodes: [], edges: [] };
  }
  const obj = raw as Record<string, unknown>;
  const rawNodes = Array.isArray(obj.nodes)
    ? obj.nodes
    : Array.isArray((obj.graph as Record<string, unknown> | undefined)?.nodes)
    ? ((obj.graph as Record<string, unknown>).nodes as unknown[])
    : [];

  const rawEdges = Array.isArray(obj.edges)
    ? obj.edges
    : Array.isArray(obj.relationships)
    ? obj.relationships
    : Array.isArray(obj.links)
    ? obj.links
    : Array.isArray((obj.graph as Record<string, unknown> | undefined)?.edges)
    ? ((obj.graph as Record<string, unknown>).edges as unknown[])
    : Array.isArray((obj.graph as Record<string, unknown> | undefined)?.relationships)
    ? ((obj.graph as Record<string, unknown>).relationships as unknown[])
    : [];

  const nodes: GraphNode[] = rawNodes.map((item, idx) => {
    const n = (item ?? {}) as Record<string, unknown>;
    const props =
      n.properties && typeof n.properties === 'object'
        ? (n.properties as Record<string, unknown>)
        : n;
    const schemaLabels = [
      ...(Array.isArray(n.labels) ? n.labels.map(String) : []),
      ...(typeof n.type === 'string' && n.type.trim() ? [n.type.trim()] : []),
    ];
    const fallbackLabels =
      typeof n.label === 'string' && n.label.trim() ? [n.label.trim()] : [];
    const rawLabels = schemaLabels.length > 0 ? schemaLabels : fallbackLabels;

    const id = String(n.id ?? n.node_id ?? props.id ?? `node-${idx}`);
    const rawDisplayLabel =
      (typeof n.label === 'string' && n.label.trim()) ||
      props.country_name ||
      props.industry_name ||
      props.port_name ||
      props.route_name ||
      props.name ||
      props.title ||
      n.name ||
      n.title ||
      props.code ||
      props.label ||
      id;
    const label = String(rawDisplayLabel).trim();
    const category = inferNodeCategory(rawLabels, props);

    return {
      id,
      label,
      category,
      rawLabels: rawLabels.length > 0 ? rawLabels : [category],
      properties: props,
    };
  });

  const edges: GraphEdge[] = rawEdges
    .map((item, idx) => {
      const e = (item ?? {}) as Record<string, unknown>;
      const source = String(e.source ?? e.from ?? e.start_node ?? e.start ?? '');
      const target = String(e.target ?? e.to ?? e.end_node ?? e.end ?? '');
      if (!source || !target) return null;
      const type = String(e.type ?? e.relationship ?? e.label ?? 'RELATED_TO');
      const properties =
        e.properties && typeof e.properties === 'object'
          ? (e.properties as Record<string, unknown>)
          : e;
      return {
        id: String(e.id ?? `edge-${idx}-${source}-${target}`),
        source,
        target,
        type,
        properties,
      };
    })
    .filter((edge): edge is GraphEdge => edge !== null);

  return { nodes, edges };
}

export function normalizeGraphStats(raw: unknown): GraphStats {
  if (!raw || typeof raw !== 'object') {
    return {
      totalNodes: null,
      totalRelationships: null,
      nodeCountsByLabel: {},
      relationshipCountsByType: {},
      raw: {},
    };
  }
  const obj = raw as Record<string, unknown>;
  const totalNodes =
    typeof obj.total_nodes === 'number'
      ? obj.total_nodes
      : typeof obj.node_count === 'number'
      ? obj.node_count
      : typeof obj.nodes === 'number'
      ? obj.nodes
      : null;

  const totalRelationships =
    typeof obj.total_relationships === 'number'
      ? obj.total_relationships
      : typeof obj.relationship_count === 'number'
      ? obj.relationship_count
      : typeof obj.edge_count === 'number'
      ? obj.edge_count
      : typeof obj.relationships === 'number'
      ? obj.relationships
      : null;

  const nodeCountsByLabel: Record<string, number> = {};
  const rawNodeCounts = obj.node_counts ?? obj.nodes_by_label ?? obj.labels;
  if (rawNodeCounts && typeof rawNodeCounts === 'object' && !Array.isArray(rawNodeCounts)) {
    Object.entries(rawNodeCounts as Record<string, unknown>).forEach(([k, v]) => {
      if (typeof v === 'number') nodeCountsByLabel[k] = v;
    });
  }

  const relationshipCountsByType: Record<string, number> = {};
  const rawRelCounts = obj.relationship_counts ?? obj.relationships_by_type ?? obj.edges_by_type;
  if (rawRelCounts && typeof rawRelCounts === 'object' && !Array.isArray(rawRelCounts)) {
    Object.entries(rawRelCounts as Record<string, unknown>).forEach(([k, v]) => {
      if (typeof v === 'number') relationshipCountsByType[k] = v;
    });
  }

  return {
    totalNodes,
    totalRelationships,
    nodeCountsByLabel,
    relationshipCountsByType,
    raw: obj,
  };
}

export function normalizeGraphSchema(raw: unknown): GraphSchema {
  if (!raw || typeof raw !== 'object') {
    return { nodeLabels: [], relationshipTypes: [], raw: {} };
  }
  const obj = raw as Record<string, unknown>;
  const nodeLabels = Array.isArray(obj.node_labels)
    ? obj.node_labels.map(String)
    : Array.isArray(obj.labels)
    ? obj.labels.map(String)
    : [];
  const relationshipTypes = Array.isArray(obj.relationship_types)
    ? obj.relationship_types.map(String)
    : Array.isArray(obj.relationships)
    ? obj.relationships.map(String)
    : [];
  return { nodeLabels, relationshipTypes, raw: obj };
}

export function getConnectedNeighbors(
  graph: GraphData,
  nodeId: string
): Array<{ edge: GraphEdge; direction: 'outgoing' | 'incoming'; neighbor: GraphNode }> {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const result: Array<{ edge: GraphEdge; direction: 'outgoing' | 'incoming'; neighbor: GraphNode }> = [];

  graph.edges.forEach((edge) => {
    if (edge.source === nodeId) {
      const neighbor = nodeMap.get(edge.target);
      if (neighbor) result.push({ edge, direction: 'outgoing', neighbor });
    } else if (edge.target === nodeId) {
      const neighbor = nodeMap.get(edge.source);
      if (neighbor) result.push({ edge, direction: 'incoming', neighbor });
    }
  });

  return result;
}

export function inferCategoryFromEventType(eventType: string): string {
  const e = eventType.toLowerCase();
  if (/(flood|storm|earthquake|fire|tsunami|weather|typhoon|hurricane)/.test(e)) {
    return 'Environmental';
  }
  if (/(strike|sanction|restriction|unrest|border|tariff)/.test(e)) {
    return 'Political and Trade';
  }
  if (/(port|congestion|closure|route|vessel|container|shipping)/.test(e)) {
    return 'Port and Logistics';
  }
  if (/(factory|production|material|power|machinery|labor|equipment)/.test(e)) {
    return 'Industrial';
  }
  if (/(cyber|communication|infrastructure|system|outage)/.test(e)) {
    return 'Technology';
  }
  return 'Uncategorized';
}

export function deriveDisruptionsFromGraph(
  graph: GraphData,
  source: DisruptionRecord['source'] = 'graph'
): DisruptionRecord[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const disruptionNodes = graph.nodes.filter((n) => n.category === 'Disruption');

  return disruptionNodes.map((node) => {
    const props = node.properties;
    const outgoingAffects = graph.edges.filter(
      (e) => e.source === node.id && e.type.toUpperCase() === 'AFFECTS'
    );
    const affectedNodes = outgoingAffects
      .map((e) => nodeMap.get(e.target))
      .filter((n): n is GraphNode => Boolean(n));

    const primaryTarget = affectedNodes[0];
    let inferredCountry = String(props.country ?? '').trim();
    if (!inferredCountry && primaryTarget) {
      if (primaryTarget.category === 'Country') {
        inferredCountry = primaryTarget.label;
      } else {
        const locatedInEdge = graph.edges.find(
          (e) => e.source === primaryTarget.id && e.type.toUpperCase() === 'LOCATED_IN'
        );
        if (locatedInEdge) {
          inferredCountry = nodeMap.get(locatedInEdge.target)?.label ?? '';
        }
      }
    }

    const eventType = String(props.event_type ?? props.type ?? node.label).trim();
    const rawCategory = String(props.category ?? props.disruption_category ?? '').trim();
    const category = rawCategory || inferCategoryFromEventType(eventType);

    return {
      id: node.id,
      title: node.label,
      category,
      eventType,
      severity: normalizeSeverityValue(props.severity),
      status: String(props.status ?? 'Active'),
      country: inferredCountry || 'Unknown',
      targetName: primaryTarget?.label ?? String(props.target ?? 'Unspecified'),
      targetType: primaryTarget?.category ?? String(props.target_type ?? 'Unknown'),
      reportedDuration: normalizeDurationValue(
        props.duration ?? props.reported_duration ?? props.duration_days
      ),
      date: String(props.date ?? props.start_date ?? props.reported_at ?? 'Unknown'),
      evidence: String(props.evidence ?? props.description ?? props.summary ?? ''),
      affectedNodeIds: affectedNodes.map((n) => n.id),
      source,
    };
  });
}

export function filterGraphData(
  graph: GraphData,
  options: {
    searchQuery?: string;
    nodeCategories?: NodeCategory[];
    relationshipTypes?: string[];
    focusNodeId?: string | null;
  }
): GraphData {
  const query = (options.searchQuery ?? '').trim().toLowerCase();
  const allowedCategories =
    options.nodeCategories && options.nodeCategories.length > 0
      ? new Set(options.nodeCategories)
      : null;
  const allowedRelTypes =
    options.relationshipTypes && options.relationshipTypes.length > 0
      ? new Set(options.relationshipTypes)
      : null;

  let candidateNodes = graph.nodes.filter((n) => {
    if (allowedCategories && !allowedCategories.has(n.category)) return false;
    if (query) {
      const matchesLabel = n.label.toLowerCase().includes(query);
      const matchesId = n.id.toLowerCase().includes(query);
      if (!matchesLabel && !matchesId) return false;
    }
    return true;
  });

  if (options.focusNodeId) {
    const neighborIds = new Set<string>([options.focusNodeId]);
    graph.edges.forEach((e) => {
      if (e.source === options.focusNodeId) neighborIds.add(e.target);
      if (e.target === options.focusNodeId) neighborIds.add(e.source);
    });
    candidateNodes = candidateNodes.filter((n) => neighborIds.has(n.id));
  }

  const nodeIds = new Set(candidateNodes.map((n) => n.id));
  const candidateEdges = graph.edges.filter((e) => {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) return false;
    if (allowedRelTypes && !allowedRelTypes.has(e.type)) return false;
    return true;
  });

  return { nodes: candidateNodes, edges: candidateEdges };
}

/**
 * Turn scored rows from GET /news/events into disruption records.
 * Only status "scored" rows have a resolved target and a GNN prediction.
 */
export function deriveDisruptionsFromNewsEvents(
  events: NewsEventRecord[],
  graph: GraphData
): DisruptionRecord[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return events
    .filter((e) => e.status === 'scored' && e.target_id && e.target_type)
    .map((event) => {
      const nodeLabel = event.target_type === 'SHIPPING_ROUTE' ? 'ShippingRoute' : 'Port';
      const targetNodeId = `${nodeLabel}:${event.target_id}`;
      const targetNode = nodeMap.get(targetNodeId);

      let country = 'Unknown';
      if (targetNode) {
        const located = graph.edges.find(
          (edge) => edge.source === targetNode.id && edge.type.toUpperCase() === 'LOCATED_IN'
        );
        country = (located && nodeMap.get(located.target)?.label) || 'Unknown';
      }

      const predictions = Array.isArray(event.prediction?.predictions)
        ? (event.prediction?.predictions as Array<Record<string, unknown>>)
        : [];
      const affectedIndustryIds = predictions
        .filter((row) => row.affected === true && typeof row.industry_id === 'string')
        .map((row) => `Industry:${row.industry_id as string}`);

      const eventType = event.event_type ?? 'Unknown';
      return {
        id: `news-${event.item_id}`,
        title: event.title,
        category: inferCategoryFromEventType(eventType),
        eventType,
        severity: normalizeSeverityValue(event.severity),
        status: 'Live news (GNN-scored)',
        country,
        targetName: targetNode?.label ?? String(event.target_id),
        targetType: nodeLabel,
        reportedDuration: normalizeDurationValue(event.duration_days),
        date: (event.published || event.ingested_at || 'Unknown').slice(0, 25),
        evidence: [event.source, event.url].filter(Boolean).join(' \u2014 '),
        affectedNodeIds: [targetNodeId, ...affectedIndustryIds],
        source: 'live-news' as const,
      };
    });
}

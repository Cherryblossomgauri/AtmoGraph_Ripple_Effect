export type ThemeMode = 'dark' | 'light';

export type PrimaryTabId =
  | 'overview'
  | 'intelligence'
  | 'network'
  | 'reports';

export type NavPageId =
  | 'overview'
  | 'disruption-monitor'
  | 'news-nlp'
  | 'graph-explorer'
  | 'impact-prediction'
  | 'entities-network'
  | 'reports-analytics'
  | 'settings-health';

export type ResolutionStatus =
  | 'matched'
  | 'unmatched'
  | 'ambiguous'
  | 'unknown';

export type EventClassificationStatus =
  | 'classified'
  | 'unclassified'
  | 'unknown';

export type ModelCompatibilityStatus =
  | 'supported'
  | 'unsupported'
  | 'unknown';

export type NodeCategory =
  | 'Country'
  | 'Port'
  | 'ShippingRoute'
  | 'Industry'
  | 'Disruption'
  | 'Other';

export type RelationshipLabel =
  | 'HAS_INDUSTRY'
  | 'SUPPLIES'
  | 'LOCATED_IN'
  | 'USES_PORT'
  | 'FROM_PORT'
  | 'TO_PORT'
  | 'AFFECTS'
  | string;

export interface GraphNode {
  id: string;
  label: string;
  category: NodeCategory;
  rawLabels: string[];
  properties: Record<string, unknown>;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: RelationshipLabel;
  properties: Record<string, unknown>;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphStats {
  totalNodes: number | null;
  totalRelationships: number | null;
  nodeCountsByLabel: Record<string, number>;
  relationshipCountsByType: Record<string, number>;
  raw: Record<string, unknown>;
}

export interface GraphSchema {
  nodeLabels: string[];
  relationshipTypes: string[];
  raw: Record<string, unknown>;
}

export interface RawAnalyzeEntity {
  text?: string;
  name?: string;
  value?: string;
  label?: string;
  type?: string;
  entity_type?: string;
  category?: string;
  status?: string;
  resolution_status?: string;
  node_id?: string | number | null;
  matched_node_id?: string | number | null;
  graph_node_id?: string | number | null;
  candidates?: Array<string | { id?: string | number; name?: string; label?: string; score?: number }>;
  candidate_matches?: Array<string | { id?: string | number; name?: string; label?: string; score?: number }>;
  score?: number;
  confidence?: number;
  [key: string]: unknown;
}

export interface NormalizedEntity {
  id: string;
  text: string;
  group:
    | 'Countries'
    | 'Ports'
    | 'Shipping Routes'
    | 'Industries'
    | 'Facilities'
    | 'Organizations'
    | 'Dates'
    | 'Durations'
    | 'Other';
  rawType: string;
  resolutionStatus: ResolutionStatus;
  graphNodeId: string | null;
  candidates: Array<{ id?: string; name: string; score?: number }>;
}

export interface AffectedIndustryPrediction {
  industryId?: string;
  industryName: string;
  impactProbability: number;
  estimatedDelayDays: number | null;
  propagationDepth: number;
  downstreamNodes?: string[];
  /** Backend flag: probability >= 0.5. Unaffected industries are filtered out. */
  affected?: boolean;
}

export interface ImpactPredictionData {
  available: boolean;
  isExperimentalSynthetic?: boolean;
  predictionStatus: 'available' | 'unsupported' | 'unavailable';
  statusReason: string;
  originalDisruption: string;
  targetEntity: string;
  targetType: string;
  eventCategory: string;
  reportedDuration: string;
  modelEstimatedDurationDays: number | null;
  propagationDepth: number | null;
  affectedIndustries: AffectedIndustryPrediction[];
  affectedNodeIds: string[];
  /** Industries scored by the GNN (all of them), vs. the top_k rows returned. */
  totalIndustries?: number;
  /** Industries the model predicts as affected (probability >= 0.5). */
  predictedAffectedCount?: number;
  warnings?: string[];
  dependencyPaths: Array<{
    from: string;
    to: string;
    relationship: string;
    probability?: number;
  }>;
}

export interface PredictNaturalLanguageOptions {
  topK: number;
  allowProxyEvents: boolean;
}

export interface NormalizedNlpAnalysis {
  id: string;
  analyzedAt: string;
  isSyntheticSample: boolean;
  inputText: string;
  entityCount: number;
  entities: NormalizedEntity[];
  entitiesByGroup: Record<NormalizedEntity['group'], NormalizedEntity[]>;
  disruptionExtraction: {
    eventTypes: string[];
    eventStatus: EventClassificationStatus;
    eventEvidence: string[];
    targetTypes: string[];
    severity: string;
    reportedDuration: string;
    rawDisruptionExtraction: Record<string, unknown> | null;
  };
  modelCompatibility: {
    status: ModelCompatibilityStatus;
    reason: string;
    supportedEventTypes: string[];
    supportedTargetTypes: string[];
    raw: unknown;
  };
  prediction: ImpactPredictionData | null;
  rawResponse: Record<string, unknown>;
}

export interface DisruptionRecord {
  id: string;
  title: string;
  category: string;
  eventType: string;
  severity: string;
  status: string;
  country: string;
  targetName: string;
  targetType: string;
  reportedDuration: string;
  date: string;
  evidence: string;
  affectedNodeIds: string[];
  source: 'graph' | 'nlp-session' | 'synthetic-sample' | 'live-news';
}

export interface ServiceEndpointHealth {
  reachable: boolean;
  statusText: string;
  latencyMs: number | null;
  payload: Record<string, unknown> | null;
  error: string | null;
}

export interface SystemHealthState {
  apiBaseUrl: string;
  lastCheckedAt: string | null;
  checking: boolean;
  root: ServiceEndpointHealth;
  health: ServiceEndpointHealth;
  graphHealth: ServiceEndpointHealth;
  nlpStatus: ServiceEndpointHealth;
}

/** One row of GET /news/events (live RSS ingestion, see backend `ingestion/`). */
export interface NewsEventRecord {
  item_id: string;
  title: string;
  url: string;
  source: string;
  published: string;
  ingested_at: string;
  status: 'scored' | 'needs_clarification' | 'no_target' | 'error' | string;
  event_type: string | null;
  target_type: string | null;
  target_id: string | null;
  severity: number | null;
  duration_days: number | null;
  message: string | null;
  warnings: string[];
  prediction: Record<string, unknown> | null;
  graph_written: number;
}

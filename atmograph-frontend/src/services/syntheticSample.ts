import { GraphData, GraphSchema, GraphStats, NormalizedNlpAnalysis } from '../types/atmograph';
import { normalizeGraphPayload, normalizeGraphSchema, normalizeGraphStats } from '../utils/graphUtils';
import { normalizeNlpResponse } from '../utils/nlpNormalizer';

/**
 * Synthetic reference dataset strictly used ONLY when the user explicitly opts into
 * "Synthetic Sample Preview" while the FastAPI backend is offline.
 * Restricted strictly to the 5 project countries: India, China, Germany, United States, Japan.
 */
const RAW_SYNTHETIC_GRAPH = {
  nodes: [
    { id: 'Country:IND', label: 'India', labels: ['Country'], properties: { country_name: 'India', country_id: 'IND', region: 'South Asia', risk_tier: 'Elevated' } },
    { id: 'Country:CHN', label: 'China', labels: ['Country'], properties: { country_name: 'China', country_id: 'CHN', region: 'East Asia', risk_tier: 'Elevated' } },
    { id: 'Country:DEU', label: 'Germany', labels: ['Country'], properties: { country_name: 'Germany', country_id: 'DEU', region: 'Europe', risk_tier: 'Moderate' } },
    { id: 'Country:USA', label: 'United States', labels: ['Country'], properties: { country_name: 'United States', country_id: 'USA', region: 'North America', risk_tier: 'Moderate' } },
    { id: 'Country:JPN', label: 'Japan', labels: ['Country'], properties: { country_name: 'Japan', country_id: 'JPN', region: 'East Asia', risk_tier: 'Elevated' } },

    { id: 'Port:PORT_IND_01', label: 'India Port', labels: ['Port'], properties: { port_name: 'India Port', port_id: 'PORT_IND_01', capacity_index: 60 } },
    { id: 'Port:PORT_CHN_01', label: 'China Port', labels: ['Port'], properties: { port_name: 'China Port', port_id: 'PORT_CHN_01', capacity_index: 67 } },
    { id: 'Port:PORT_DEU_01', label: 'Germany Port', labels: ['Port'], properties: { port_name: 'Germany Port', port_id: 'PORT_DEU_01', capacity_index: 94 } },
    { id: 'Port:PORT_USA_01', label: 'United States Port', labels: ['Port'], properties: { port_name: 'United States Port', port_id: 'PORT_USA_01', capacity_index: 77 } },
    { id: 'Port:PORT_JPN_01', label: 'Japan Port', labels: ['Port'], properties: { port_name: 'Japan Port', port_id: 'PORT_JPN_01', capacity_index: 81 } },

    { id: 'ShippingRoute:ROUTE_001', label: 'ROUTE_001', labels: ['ShippingRoute'], properties: { route_id: 'ROUTE_001', transit_days: 8, route_capacity_index: 58 } },
    { id: 'ShippingRoute:ROUTE_002', label: 'ROUTE_002', labels: ['ShippingRoute'], properties: { route_id: 'ROUTE_002', transit_days: 18, route_capacity_index: 50 } },
    { id: 'ShippingRoute:ROUTE_003', label: 'ROUTE_003', labels: ['ShippingRoute'], properties: { route_id: 'ROUTE_003', transit_days: 19, route_capacity_index: 40 } },
    { id: 'ShippingRoute:ROUTE_004', label: 'ROUTE_004', labels: ['ShippingRoute'], properties: { route_id: 'ROUTE_004', transit_days: 28, route_capacity_index: 96 } },
    { id: 'ShippingRoute:ROUTE_005', label: 'ROUTE_005', labels: ['ShippingRoute'], properties: { route_id: 'ROUTE_005', transit_days: 21, route_capacity_index: 88 } },

    { id: 'Industry:IND_CHEM', label: 'Chemicals', labels: ['Industry'], properties: { industry_id: 'IND_CHEM', industry_name: 'Chemicals', criticality: 'High' } },
    { id: 'Industry:JPN_SEMI', label: 'Semiconductors', labels: ['Industry'], properties: { industry_id: 'JPN_SEMI', industry_name: 'Semiconductors', criticality: 'Critical' } },
    { id: 'Industry:DEU_AUTO', label: 'Automobile', labels: ['Industry'], properties: { industry_id: 'DEU_AUTO', industry_name: 'Automobile', criticality: 'High' } },
    { id: 'Industry:USA_ELEC', label: 'Electronics', labels: ['Industry'], properties: { industry_id: 'USA_ELEC', industry_name: 'Electronics', criticality: 'High' } },
    { id: 'Industry:CHN_SEMI', label: 'Semiconductors', labels: ['Industry'], properties: { industry_id: 'CHN_SEMI', industry_name: 'Semiconductors', criticality: 'Critical' } },
    { id: 'Industry:IND_PHAR', label: 'Pharmaceuticals', labels: ['Industry'], properties: { industry_id: 'IND_PHAR', industry_name: 'Pharmaceuticals', criticality: 'High' } },

    {
      id: 'Disruption:DISR_001',
      label: 'FACTORY_SHUTDOWN',
      labels: ['Disruption'],
      properties: {
        disruption_id: 'DISR_001',
        event_type: 'FACTORY_SHUTDOWN',
        category: 'Industrial',
        severity: 'High',
        status: 'Active',
        duration: '5 days',
        date: '2026-12-08',
        evidence: 'Power substation fault halted semiconductor wafer production lines near Japan Port.',
      },
    },
    {
      id: 'Disruption:DISR_002',
      label: 'PORT_STRIKE',
      labels: ['Disruption'],
      properties: {
        disruption_id: 'DISR_002',
        event_type: 'PORT_STRIKE',
        category: 'Port and Logistics',
        severity: 'High',
        status: 'Monitoring',
        duration: null,
        date: '2026-12-09',
        evidence: 'Berth congestion and labor slowdown at India Port delaying ROUTE_001 container flows.',
      },
    },
    {
      id: 'Disruption:DISR_003',
      label: 'STORM',
      labels: ['Disruption'],
      properties: {
        disruption_id: 'DISR_003',
        event_type: 'STORM',
        category: 'Environmental',
        severity: 'Medium',
        status: 'Stabilizing',
        duration: '72 hours',
        date: '2026-12-06',
        evidence: 'Severe storm system halted container crane operations at China Port for 72 hours.',
      },
    },
  ],
  relationships: [
    { id: 'r1', source: 'Port:PORT_IND_01', target: 'Country:IND', type: 'LOCATED_IN' },
    { id: 'r2', source: 'Port:PORT_CHN_01', target: 'Country:CHN', type: 'LOCATED_IN' },
    { id: 'r3', source: 'Port:PORT_DEU_01', target: 'Country:DEU', type: 'LOCATED_IN' },
    { id: 'r4', source: 'Port:PORT_USA_01', target: 'Country:USA', type: 'LOCATED_IN' },
    { id: 'r5', source: 'Port:PORT_JPN_01', target: 'Country:JPN', type: 'LOCATED_IN' },

    { id: 'r6', source: 'Country:IND', target: 'Industry:IND_CHEM', type: 'HAS_INDUSTRY' },
    { id: 'r7', source: 'Country:IND', target: 'Industry:IND_PHAR', type: 'HAS_INDUSTRY' },
    { id: 'r8', source: 'Country:CHN', target: 'Industry:CHN_SEMI', type: 'HAS_INDUSTRY' },
    { id: 'r9', source: 'Country:JPN', target: 'Industry:JPN_SEMI', type: 'HAS_INDUSTRY' },
    { id: 'r10', source: 'Country:DEU', target: 'Industry:DEU_AUTO', type: 'HAS_INDUSTRY' },
    { id: 'r11', source: 'Country:USA', target: 'Industry:USA_ELEC', type: 'HAS_INDUSTRY' },

    { id: 'r12', source: 'Industry:IND_CHEM', target: 'Industry:CHN_SEMI', type: 'SUPPLIES' },
    { id: 'r13', source: 'Industry:JPN_SEMI', target: 'Industry:DEU_AUTO', type: 'SUPPLIES' },
    { id: 'r14', source: 'Industry:CHN_SEMI', target: 'Industry:USA_ELEC', type: 'SUPPLIES' },

    { id: 'r15', source: 'Industry:JPN_SEMI', target: 'Port:PORT_JPN_01', type: 'USES_PORT' },
    { id: 'r16', source: 'Industry:IND_CHEM', target: 'Port:PORT_IND_01', type: 'USES_PORT' },
    { id: 'r17', source: 'Industry:DEU_AUTO', target: 'Port:PORT_DEU_01', type: 'USES_PORT' },

    { id: 'r18', source: 'Port:PORT_IND_01', target: 'ShippingRoute:ROUTE_001', type: 'FROM_PORT' },
    { id: 'r19', source: 'ShippingRoute:ROUTE_001', target: 'Port:PORT_CHN_01', type: 'TO_PORT' },
    { id: 'r20', source: 'Port:PORT_CHN_01', target: 'ShippingRoute:ROUTE_002', type: 'FROM_PORT' },
    { id: 'r21', source: 'ShippingRoute:ROUTE_002', target: 'Port:PORT_JPN_01', type: 'TO_PORT' },
    { id: 'r22', source: 'Port:PORT_CHN_01', target: 'ShippingRoute:ROUTE_003', type: 'FROM_PORT' },
    { id: 'r23', source: 'ShippingRoute:ROUTE_003', target: 'Port:PORT_DEU_01', type: 'TO_PORT' },
    { id: 'r24', source: 'Port:PORT_JPN_01', target: 'ShippingRoute:ROUTE_004', type: 'FROM_PORT' },
    { id: 'r25', source: 'ShippingRoute:ROUTE_004', target: 'Port:PORT_USA_01', type: 'TO_PORT' },
    { id: 'r26', source: 'Port:PORT_DEU_01', target: 'ShippingRoute:ROUTE_005', type: 'FROM_PORT' },
    { id: 'r27', source: 'ShippingRoute:ROUTE_005', target: 'Port:PORT_USA_01', type: 'TO_PORT' },

    { id: 'r28', source: 'Disruption:DISR_001', target: 'Port:PORT_JPN_01', type: 'AFFECTS' },
    { id: 'r29', source: 'Disruption:DISR_001', target: 'Industry:JPN_SEMI', type: 'AFFECTS' },
    { id: 'r30', source: 'Disruption:DISR_002', target: 'Port:PORT_IND_01', type: 'AFFECTS' },
    { id: 'r31', source: 'Disruption:DISR_002', target: 'ShippingRoute:ROUTE_001', type: 'AFFECTS' },
    { id: 'r32', source: 'Disruption:DISR_003', target: 'Port:PORT_CHN_01', type: 'AFFECTS' },
    { id: 'r33', source: 'Disruption:DISR_003', target: 'Industry:CHN_SEMI', type: 'AFFECTS' },
  ],
};

export function getSyntheticGraphSample(): GraphData {
  return normalizeGraphPayload(RAW_SYNTHETIC_GRAPH);
}

export function getSyntheticGraphStats(): GraphStats {
  return normalizeGraphStats({
    total_nodes: RAW_SYNTHETIC_GRAPH.nodes.length,
    total_relationships: RAW_SYNTHETIC_GRAPH.relationships.length,
    node_counts: {
      Country: 5,
      Port: 5,
      ShippingRoute: 5,
      Industry: 6,
      Disruption: 3,
    },
    relationship_counts: {
      LOCATED_IN: 5,
      HAS_INDUSTRY: 6,
      SUPPLIES: 3,
      USES_PORT: 3,
      FROM_PORT: 5,
      TO_PORT: 5,
      AFFECTS: 6,
    },
  });
}

export function getSyntheticGraphSchema(): GraphSchema {
  return normalizeGraphSchema({
    node_labels: ['Country', 'Port', 'ShippingRoute', 'Industry', 'Disruption'],
    relationship_types: [
      'HAS_INDUSTRY',
      'SUPPLIES',
      'LOCATED_IN',
      'USES_PORT',
      'FROM_PORT',
      'TO_PORT',
      'AFFECTS',
    ],
  });
}

export function generateSyntheticNlpSample(text: string): NormalizedNlpAnalysis {
  const lower = text.toLowerCase();

  if (lower.includes('cyberattack') || lower.includes('communication')) {
    return normalizeNlpResponse(
      {
        input_text: text,
        entity_count: 3,
        entities: [
          {
            text: 'Container terminal systems',
            type: 'Facility',
            resolution_status: 'unmatched',
          },
          {
            text: 'Port scheduling network',
            type: 'Organization',
            resolution_status: 'unmatched',
          },
          {
            text: 'Germany Port',
            type: 'Port',
            resolution_status: 'ambiguous',
            candidates: [
              { id: 'Port:PORT_DEU_01', name: 'Germany Port', score: 0.61 },
            ],
          },
        ],
        event_types: ['Cyberattack', 'Communication Failure'],
        event_status: 'classified',
        event_evidence: [text.slice(0, 140)],
        target_types: ['Facility', 'Port'],
        severity: null,
        duration: null,
        model_compatibility: {
          status: 'unsupported',
          reason:
            'Technology events (Cyberattack, Communication Failure) are outside the experimental GNN training schema.',
          supported_event_types: ['FACTORY_SHUTDOWN', 'PORT_STRIKE', 'STORM', 'FLOOD', 'ROUTE_CLOSURE'],
          supported_target_types: ['Country', 'Port', 'Industry', 'ShippingRoute'],
        },
      },
      text,
      { isSyntheticSample: true }
    );
  }

  if (lower.includes('india') || lower.includes('route_001')) {
    return normalizeNlpResponse(
      {
        input_text: text,
        entity_count: 5,
        entities: [
          { text: 'India Port', type: 'Port', resolution_status: 'matched', graph_node_id: 'Port:PORT_IND_01' },
          { text: 'ROUTE_001', type: 'ShippingRoute', resolution_status: 'matched', graph_node_id: 'ShippingRoute:ROUTE_001' },
          { text: 'China Port', type: 'Port', resolution_status: 'matched', graph_node_id: 'Port:PORT_CHN_01' },
          { text: 'Germany Port', type: 'Port', resolution_status: 'matched', graph_node_id: 'Port:PORT_DEU_01' },
          { text: 'Chemicals', type: 'Industry', resolution_status: 'matched', graph_node_id: 'Industry:IND_CHEM' },
        ],
        event_types: ['Port Congestion', 'Vessel Delay'],
        event_status: 'classified',
        event_evidence: ['Severe port congestion at India Port and delays along shipping corridor ROUTE_001'],
        target_types: ['Port', 'ShippingRoute'],
        severity: 'Not specified',
        duration: null,
        model_compatibility: {
          status: 'unsupported',
          reason:
            'Reported duration is Unknown; experimental GNN inference requires a resolved disruption duration or explicit node horizon.',
        },
      },
      text,
      { isSyntheticSample: true }
    );
  }

  if (lower.includes('china') || lower.includes('storm')) {
    return normalizeNlpResponse(
      {
        input_text: text,
        entity_count: 6,
        entities: [
          { text: 'China', type: 'Country', resolution_status: 'matched', graph_node_id: 'Country:CHN' },
          { text: 'China Port', type: 'Port', resolution_status: 'matched', graph_node_id: 'Port:PORT_CHN_01' },
          { text: 'United States Port', type: 'Port', resolution_status: 'matched', graph_node_id: 'Port:PORT_USA_01' },
          { text: 'Semiconductors', type: 'Industry', resolution_status: 'matched', graph_node_id: 'Industry:CHN_SEMI' },
          { text: 'March 14', type: 'Date', resolution_status: 'unknown' },
          { text: '72 hours', type: 'Duration', resolution_status: 'unknown' },
        ],
        event_types: ['Storm', 'Machinery Failure'],
        event_status: 'classified',
        event_evidence: ['Severe storm struck eastern China', 'delaying semiconductor exports via China Port for 72 hours'],
        target_types: ['Country', 'Port', 'Industry'],
        severity: 'High',
        duration: '72 hours',
        model_compatibility: {
          status: 'supported',
          reason: 'Synthetic preview scenario matches trained GNN node/event schema (experimental).',
          supported_event_types: ['STORM', 'FACTORY_SHUTDOWN', 'PORT_STRIKE'],
          supported_target_types: ['Country', 'Port', 'Industry'],
        },
        prediction: {
          available: true,
          is_synthetic: true,
          status: 'available',
          reason: 'Experimental GNN propagation computed over synthetic Neo4j dependency graph.',
          target_entity: 'Semiconductors (China)',
          target_type: 'Industry',
          estimated_impact_duration_days: 6.5,
          propagation_depth: 3,
          affected_node_ids: ['Industry:CHN_SEMI', 'Industry:USA_ELEC', 'Industry:DEU_AUTO', 'Port:PORT_CHN_01'],
          affected_industries: [
            { industry_id: 'Industry:CHN_SEMI', industry_name: 'Semiconductors (China)', impact_probability: 0.91, estimated_delay_days: 4.5, propagation_depth: 1 },
            { industry_id: 'Industry:USA_ELEC', industry_name: 'Electronics (United States)', impact_probability: 0.78, estimated_delay_days: 6.5, propagation_depth: 2 },
            { industry_id: 'Industry:DEU_AUTO', industry_name: 'Automobile (Germany)', impact_probability: 0.54, estimated_delay_days: 9.0, propagation_depth: 3 },
          ],
          dependency_paths: [
            { from: 'China', to: 'Semiconductors', relationship: 'HAS_INDUSTRY', probability: 0.91 },
            { from: 'Semiconductors', to: 'Electronics', relationship: 'SUPPLIES', probability: 0.78 },
            { from: 'China Port', to: 'United States Port', relationship: 'ROUTE_004', probability: 0.64 },
          ],
        },
      },
      text,
      { isSyntheticSample: true }
    );
  }

  // Default Japan Semiconductor / general fallback in Synthetic Preview
  return normalizeNlpResponse(
    {
      input_text: text,
      entity_count: 5,
      entities: [
        { text: 'Japan', type: 'Country', resolution_status: 'matched', graph_node_id: 'Country:JPN' },
        { text: 'Japan Port', type: 'Port', resolution_status: 'matched', graph_node_id: 'Port:PORT_JPN_01' },
        { text: 'Semiconductors', type: 'Industry', resolution_status: 'matched', graph_node_id: 'Industry:JPN_SEMI' },
        { text: 'Wafer fabrication lines', type: 'Facility', resolution_status: 'unmatched' },
        { text: 'five days', type: 'Duration', resolution_status: 'unknown' },
      ],
      event_types: ['Factory Shutdown', 'Power Outage'],
      event_status: 'classified',
      event_evidence: ['A major factory shutdown in Japan is disrupting semiconductor exports through Japan Port for five days'],
      target_types: ['Country', 'Port', 'Industry'],
      severity: 'High',
      duration: 'five days',
      model_compatibility: {
        status: 'supported',
        reason: 'Matches experimental GNN schema for Industrial disruption on Country/Port/Industry targets.',
      },
      prediction: {
        available: true,
        is_synthetic: true,
        status: 'available',
        reason: 'Experimental GNN propagation computed over synthetic Neo4j dependency graph.',
        target_entity: 'Japan Port / Semiconductors',
        target_type: 'Port & Industry',
        estimated_impact_duration_days: 8.2,
        propagation_depth: 2,
        affected_node_ids: ['Port:PORT_JPN_01', 'Industry:JPN_SEMI', 'Industry:DEU_AUTO', 'Industry:USA_ELEC', 'ShippingRoute:ROUTE_004'],
        affected_industries: [
          { industry_id: 'Industry:JPN_SEMI', industry_name: 'Semiconductors (Japan)', impact_probability: 0.94, estimated_delay_days: 5.5, propagation_depth: 1 },
          { industry_id: 'Industry:DEU_AUTO', industry_name: 'Automobile (Germany)', impact_probability: 0.72, estimated_delay_days: 8.2, propagation_depth: 2 },
          { industry_id: 'Industry:USA_ELEC', industry_name: 'Electronics (United States)', impact_probability: 0.67, estimated_delay_days: 7.0, propagation_depth: 2 },
        ],
        dependency_paths: [
          { from: 'Japan Port', to: 'Japan', relationship: 'LOCATED_IN', probability: 0.94 },
          { from: 'Japan', to: 'Semiconductors', relationship: 'HAS_INDUSTRY', probability: 0.94 },
          { from: 'Semiconductors', to: 'Automobile', relationship: 'SUPPLIES', probability: 0.72 },
          { from: 'Japan Port', to: 'United States Port', relationship: 'ROUTE_004', probability: 0.67 },
        ],
      },
    },
    text,
    { isSyntheticSample: true }
  );
}

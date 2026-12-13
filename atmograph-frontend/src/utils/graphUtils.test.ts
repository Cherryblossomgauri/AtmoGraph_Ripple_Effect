import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveDisruptionsFromGraph,
  filterGraphData,
  getConnectedNeighbors,
  normalizeGraphPayload,
} from './graphUtils';

const rawSample = {
  nodes: [
    { id: 'c1', labels: ['Country'], properties: { name: 'Japan' } },
    { id: 'p1', labels: ['Port'], properties: { name: 'Japan Port' } },
    { id: 'i1', labels: ['Industry'], properties: { name: 'Semiconductors' } },
    {
      id: 'd1',
      labels: ['Disruption'],
      properties: {
        name: 'Power Outage at Fab',
        category: 'Industrial',
        severity: 'High',
        duration: '5 days',
      },
    },
  ],
  relationships: [
    { id: 'e1', source: 'p1', target: 'c1', type: 'LOCATED_IN' },
    { id: 'e2', source: 'c1', target: 'i1', type: 'HAS_INDUSTRY' },
    { id: 'e3', source: 'd1', target: 'p1', type: 'AFFECTS' },
  ],
};

test('normalizeGraphPayload normalizes Neo4j-style nodes and relationships', () => {
  const graph = normalizeGraphPayload(rawSample);
  assert.equal(graph.nodes.length, 4);
  assert.equal(graph.edges.length, 3);
  assert.equal(graph.nodes[0].category, 'Country');
  assert.equal(graph.nodes[3].category, 'Disruption');
});

test('getConnectedNeighbors returns both incoming and outgoing links', () => {
  const graph = normalizeGraphPayload(rawSample);
  const neighbors = getConnectedNeighbors(graph, 'p1');
  assert.equal(neighbors.length, 2);
  assert.ok(neighbors.some((n) => n.direction === 'outgoing' && n.neighbor.id === 'c1'));
  assert.ok(neighbors.some((n) => n.direction === 'incoming' && n.neighbor.id === 'd1'));
});

test('deriveDisruptionsFromGraph infers country via AFFECTS -> LOCATED_IN chain', () => {
  const graph = normalizeGraphPayload(rawSample);
  const disruptions = deriveDisruptionsFromGraph(graph);
  assert.equal(disruptions.length, 1);
  assert.equal(disruptions[0].targetName, 'Japan Port');
  assert.equal(disruptions[0].country, 'Japan');
  assert.equal(disruptions[0].reportedDuration, '5 days');
});

test('filterGraphData restricts nodes by focusNodeId neighborhood', () => {
  const graph = normalizeGraphPayload(rawSample);
  const focused = filterGraphData(graph, { focusNodeId: 'c1' });
  assert.equal(focused.nodes.length, 3);
  assert.equal(focused.edges.length, 2);
});

test('Disruption node with Port and Logistics category property is classified as Disruption, not Port', () => {
  const graph = normalizeGraphPayload({
    nodes: [
      {
        id: 'dis-port-cong',
        labels: ['Disruption'],
        properties: {
          name: 'India Port Congestion',
          category: 'Port and Logistics',
          event_type: 'Port Congestion',
          duration: null,
        },
      },
    ],
    relationships: [],
  });
  assert.equal(graph.nodes[0].category, 'Disruption');
  const disruptions = deriveDisruptionsFromGraph(graph);
  assert.equal(disruptions.length, 1);
  assert.equal(disruptions[0].reportedDuration, 'Unknown');
});

test('live /graph nodes prefer n.label over id and derive duration_days, start_date, numeric severity, and category', () => {
  const liveGraph = normalizeGraphPayload({
    nodes: [
      { id: 'Country:IND', label: 'India', type: 'Country', properties: { country_id: 'IND', name: 'India' } },
      { id: 'Port:PORT_IND', label: ' India Port', type: 'Port', properties: { port_id: 'PORT_IND' } },
      { id: 'Industry:CHN_SEMI', label: 'Semiconductors', type: 'Industry', properties: { industry_id: 'CHN_SEMI' } },
      {
        id: 'Disruption:DISR_001',
        label: 'PORT_STRIKE',
        type: 'Disruption',
        properties: {
          disruption_id: 'DISR_001',
          event_type: 'PORT_STRIKE',
          severity: 3,
          duration_days: 28,
          start_date: '2025-01-10',
          is_synthetic: true,
        },
      },
    ],
    edges: [
      { source: 'Port:PORT_IND', target: 'Country:IND', type: 'LOCATED_IN' },
      { source: 'Disruption:DISR_001', target: 'Port:PORT_IND', type: 'AFFECTS' },
    ],
  });

  assert.equal(liveGraph.nodes[0].label, 'India');
  assert.equal(liveGraph.nodes[0].category, 'Country');
  assert.equal(liveGraph.nodes[1].label, 'India Port');
  assert.equal(liveGraph.nodes[1].category, 'Port');
  assert.equal(liveGraph.nodes[2].label, 'Semiconductors');
  assert.equal(liveGraph.nodes[2].category, 'Industry');
  assert.equal(liveGraph.nodes[3].label, 'PORT_STRIKE');
  assert.equal(liveGraph.nodes[3].category, 'Disruption');

  const disruptions = deriveDisruptionsFromGraph(liveGraph);
  assert.equal(disruptions.length, 1);
  assert.equal(disruptions[0].title, 'PORT_STRIKE');
  assert.equal(disruptions[0].category, 'Political and Trade');
  assert.equal(disruptions[0].severity, 'Medium (3/5)');
  assert.equal(disruptions[0].reportedDuration, '28 days');
  assert.equal(disruptions[0].date, '2025-01-10');
  assert.equal(disruptions[0].country, 'India');
  assert.equal(disruptions[0].targetName, 'India Port');
});


import { deriveDisruptionsFromNewsEvents } from './graphUtils';
import { formatErrorDetail } from './errorUtils';

test('live news events become disruption records with graph-format node ids', () => {
  const graph = normalizeGraphPayload({
    nodes: [
      { id: 'Country:CHN', labels: ['Country'], properties: { country_name: 'China' } },
      { id: 'Port:PORT_CHN_01', labels: ['Port'], properties: { port_name: 'Synthetic China Port' } },
    ],
    relationships: [
      { id: 'r1', source: 'Port:PORT_CHN_01', target: 'Country:CHN', type: 'LOCATED_IN', properties: {} },
    ],
  });
  const scored = {
    item_id: 'a1', title: 'Dockworkers walked out', url: 'https://example.com/a', source: 'Maritime Daily',
    published: '2026-12-07', ingested_at: '2026-12-07T08:00:00+00:00', status: 'scored',
    event_type: 'PORT_STRIKE', target_type: 'PORT', target_id: 'PORT_CHN_01', severity: 5, duration_days: 7,
    message: null, warnings: [], graph_written: 1,
    prediction: { predictions: [
      { industry_id: 'IND_AGRI', affected: true },
      { industry_id: 'IND_MIN', affected: false },
    ] },
  };
  const skipped = { ...scored, item_id: 'b2', status: 'no_target', target_id: null, target_type: null };
  const records = deriveDisruptionsFromNewsEvents([scored, skipped] as never, graph);
  assert.equal(records.length, 1, 'only scored events are shown');
  assert.equal(records[0].country, 'China');
  assert.equal(records[0].targetName, 'Synthetic China Port');
  assert.equal(records[0].source, 'live-news');
  assert.deepEqual(records[0].affectedNodeIds, ['Port:PORT_CHN_01', 'Industry:IND_AGRI']);
});

test('FastAPI validation errors are readable, not [object Object]', () => {
  const detail = [{ loc: ['body', 'text'], msg: 'Field required', type: 'missing' }];
  assert.equal(formatErrorDetail(detail, 'x'), 'text: Field required');
  assert.equal(formatErrorDetail('plain message', 'x'), 'plain message');
  assert.equal(formatErrorDetail(undefined, 'fallback'), 'fallback');
});

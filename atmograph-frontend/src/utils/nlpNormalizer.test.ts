import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeDurationValue,
  normalizeNlpResponse,
  normalizeSeverityValue,
} from './nlpNormalizer';

test('missing or zero duration normalizes to Unknown rather than 0', () => {
  assert.equal(normalizeDurationValue(null), 'Unknown');
  assert.equal(normalizeDurationValue(undefined), 'Unknown');
  assert.equal(normalizeDurationValue(''), 'Unknown');
  assert.equal(normalizeDurationValue(0), 'Unknown');
  assert.equal(normalizeDurationValue('none'), 'Unknown');
  assert.equal(normalizeDurationValue('five days'), 'five days');
  assert.equal(normalizeDurationValue({ value: 5, unit: 'days' }), '5 days');
});

test('missing severity normalizes to Not specified', () => {
  assert.equal(normalizeSeverityValue(null), 'Not specified');
  assert.equal(normalizeSeverityValue(undefined), 'Not specified');
  assert.equal(normalizeSeverityValue(''), 'Not specified');
  assert.equal(normalizeSeverityValue('High'), 'High');
});

test('normalizeNlpResponse preserves matched, ambiguous, unmatched entities and separates dates from durations', () => {
  const payload = {
    input_text: 'On March 14, a shutdown in Japan disrupted semiconductor exports via China Port.',
    entity_count: 4,
    entities: [
      { text: 'Japan', type: 'Country', resolution_status: 'matched', graph_node_id: 'Country:JPN' },
      {
        text: 'China Port',
        type: 'Port',
        resolution_status: 'ambiguous',
        candidates: [{ id: 'Port:PORT_CHN_01', name: 'China Port', score: 0.72 }],
      },
      { text: 'Semiconductor', type: 'Industry', resolution_status: 'matched', graph_node_id: 'Industry:JPN_SEMI' },
      { text: 'Acme Fab', type: 'Facility', resolution_status: 'unmatched' },
      { text: 'March 14', type: 'Date', resolution_status: 'unknown' },
    ],
    event_types: ['Factory Shutdown'],
    event_status: 'classified',
    event_evidence: ['a shutdown in Japan disrupted semiconductor exports'],
    target_types: ['Country', 'Industry'],
    severity: null,
    duration: null,
    model_compatibility: {
      status: 'unsupported',
      reason: 'Missing duration prevents GNN sequence horizon estimation.',
    },
  };

  const result = normalizeNlpResponse(payload, payload.input_text);
  assert.equal(result.entityCount, 4);
  assert.equal(result.disruptionExtraction.reportedDuration, 'Unknown');
  assert.equal(result.disruptionExtraction.severity, 'Not specified');
  assert.equal(result.entitiesByGroup.Countries.length, 1);
  assert.equal(result.entitiesByGroup.Ports[0].resolutionStatus, 'ambiguous');
  assert.equal(result.entitiesByGroup.Facilities[0].resolutionStatus, 'unmatched');
  assert.equal(result.entitiesByGroup.Dates.length, 1);
  assert.equal(result.entitiesByGroup.Durations.length, 0);
  assert.equal(result.modelCompatibility.status, 'unsupported');
});

test('normalizeNlpResponse parses top-level predictions and proxy event warnings from /predict/natural-language', () => {
  const payload = {
    input_text: 'A factory fire in Japan halted semiconductor production.',
    entities: [
      { text: 'Japan', type: 'Country', resolution_status: 'matched', graph_node_id: 'Country:JPN' },
      { text: 'Semiconductors', type: 'Industry', resolution_status: 'matched', graph_node_id: 'Industry:IND_SEMI' },
    ],
    event_types: ['FIRE'],
    event_status: 'classified',
    model_compatibility: { status: 'supported' },
    warnings: ['FIRE scored using proxy event EQUIPMENT_FAILURE.'],
    predictions: [
      { industry_id: 'Industry:IND_SEMI', industry_name: 'Semiconductors', probability: 0.88, delay_days: 5.5, hop: 1 },
      { industry_id: 'Industry:IND_AUTO', industry_name: 'Automobile', probability: 64, delay_days: 8.0, hop: 2 },
    ],
  };

  const result = normalizeNlpResponse(payload, payload.input_text);
  assert.ok(result.prediction);
  assert.equal(result.prediction.available, true);
  assert.equal(result.prediction.affectedIndustries.length, 2);
  assert.equal(result.prediction.affectedIndustries[1].impactProbability, 0.64);
  assert.deepEqual(result.prediction.warnings, ['FIRE scored using proxy event EQUIPMENT_FAILURE.']);
});

test('normalizeNlpResponse handles live FastAPI /analyze severity, duration, evidence objects, and other_entities', () => {
  const livePayload = {
    input_text: 'A major factory shutdown in Japan is disrupting semiconductor exports for five days.',
    entities: [
      { text: 'Japan', label: 'COUNTRY', status: 'matched', node_id: 'Country:JPN', node_name: 'Japan' },
    ],
    entity_count: 1,
    other_entities: [{ text: 'five days', label: 'DATE' }],
    disruption_extraction: {
      event_types: ['FACTORY_SHUTDOWN'],
      event_status: 'detected',
      event_evidence: [{ event_type: 'FACTORY_SHUTDOWN', evidence: 'factory shutdown', start: 8, end: 24 }],
      target_types: ['INDUSTRY'],
      severity: { value: 4.0, status: 'inferred_from_wording', source: 'textual_major' },
      duration: { value_days: 5.0, status: 'reported', source_text: 'five days', is_range: false },
      model_compatibility: {
        status: 'not_checked',
        note: 'Event extraction does not mean the GNN has been trained to predict this event type.',
      },
    },
  };

  const result = normalizeNlpResponse(livePayload, livePayload.input_text);
  assert.equal(result.disruptionExtraction.eventStatus, 'classified');
  assert.deepEqual(result.disruptionExtraction.eventEvidence, ['factory shutdown']);
  assert.equal(result.disruptionExtraction.severity, 'High (4/5)');
  assert.equal(result.disruptionExtraction.reportedDuration, 'five days (5 days)');
  assert.equal(result.modelCompatibility.status, 'unknown');
  assert.equal(
    result.modelCompatibility.reason,
    'Event extraction does not mean the GNN has been trained to predict this event type.'
  );
  assert.equal(result.entitiesByGroup.Dates.length, 1);
});

// ---- Contract tests against real POST /predict/natural-language payloads ----
import fs from 'node:fs';

function fixture(name: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
}

test('predict success: event, target, severity, duration and warnings come from the nested payload', () => {
  const n = normalizeNlpResponse(fixture('backend-predict-success.json'), 'fallback');
  assert.deepEqual(n.disruptionExtraction.eventTypes, ['PORT_STRIKE']);
  assert.equal(n.disruptionExtraction.eventStatus, 'classified');
  assert.equal(n.disruptionExtraction.severity, 'High (5/5)');
  assert.equal(n.disruptionExtraction.reportedDuration, 'a week (7 days)');
  assert.equal(n.modelCompatibility.status, 'supported');
  assert.ok(n.entities.length >= 1, 'entities are nested under nlp.entities');

  const p = n.prediction!;
  assert.equal(p.predictionStatus, 'available');
  assert.equal(p.targetEntity, 'Synthetic China Port');
  assert.equal(p.targetType, 'PORT');
  assert.equal(p.eventCategory, 'PORT_STRIKE');
  assert.ok(p.warnings!.some((w) => w.includes('inferred from the country')));
  assert.equal(p.isExperimentalSynthetic, true);
});

test('predict success: only industries flagged affected are listed, with real delay and hops', () => {
  const p = normalizeNlpResponse(fixture('backend-predict-success.json'), 'x').prediction!;
  assert.equal(p.affectedIndustries.length, 1, 'the 12% industry is not affected');
  const [agri] = p.affectedIndustries;
  assert.equal(agri.industryName, 'Agriculture');
  assert.equal(agri.estimatedDelayDays, 3.2);
  assert.equal(agri.propagationDepth, 0, 'hop 0 must not be replaced by the default 1');
  assert.equal(p.totalIndustries, 2);
  assert.equal(p.predictedAffectedCount, 1);
});

test('predict success: affectedNodeIds use the graph id format (Industry:<id>)', () => {
  const p = normalizeNlpResponse(fixture('backend-predict-success.json'), 'x').prediction!;
  assert.deepEqual(p.affectedNodeIds, ['Industry:IND_AGRI']);
});

test('needs_clarification keeps the backend message and marks unsupported events', () => {
  const n = normalizeNlpResponse(fixture('backend-predict-clarification.json'), 'x');
  assert.equal(n.modelCompatibility.status, 'unsupported');
  assert.match(n.modelCompatibility.reason, /not trained on/);
  assert.equal(n.prediction!.available, false);
  assert.equal(n.prediction!.predictionStatus, 'unsupported');
  assert.match(n.prediction!.statusReason, /PORT_CONGESTION/);
  assert.equal(n.prediction!.affectedIndustries.length, 0);
});

test('a default severity or duration is labelled as assumed, never shown as reported', () => {
  const raw = fixture('backend-predict-success.json');
  (raw.extraction as Record<string, unknown>).severity_source = 'default_assumption';
  (raw.extraction as Record<string, unknown>).duration_source = 'default_assumption';
  const n = normalizeNlpResponse(raw, 'x');
  assert.match(n.disruptionExtraction.severity, /assumed default/);
  assert.match(n.disruptionExtraction.reportedDuration, /^Not stated \(model assumed 7 days\)$/);
});

test('/analyze payload from the current backend still normalizes', () => {
  const n = normalizeNlpResponse(fixture('backend-analyze.json'), 'x');
  assert.ok(n.entities.some((e) => e.group === 'Ports' && e.resolutionStatus === 'matched'));
  assert.equal(n.prediction, null);
});

import {
  EventClassificationStatus,
  ImpactPredictionData,
  ModelCompatibilityStatus,
  NormalizedEntity,
  NormalizedNlpAnalysis,
  RawAnalyzeEntity,
  ResolutionStatus,
} from '../types/atmograph';

const EMPTY_ENTITY_GROUPS: Record<NormalizedEntity['group'], NormalizedEntity[]> = {
  Countries: [],
  Ports: [],
  'Shipping Routes': [],
  Industries: [],
  Facilities: [],
  Organizations: [],
  Dates: [],
  Durations: [],
  Other: [],
};

export function normalizeResolutionStatus(raw?: unknown): ResolutionStatus {
  if (typeof raw !== 'string') return 'unknown';
  const s = raw.trim().toLowerCase();
  if (s === 'matched' || s === 'resolved' || s === 'exact') return 'matched';
  if (s === 'ambiguous' || s === 'partial' || s === 'uncertain' || s === 'multiple') {
    return 'ambiguous';
  }
  if (s === 'unmatched' || s === 'unresolved' || s === 'failed' || s === 'not_found') {
    return 'unmatched';
  }
  return 'unknown';
}

export function normalizeEventStatus(raw?: unknown): EventClassificationStatus {
  if (typeof raw !== 'string') return 'unknown';
  const s = raw.trim().toLowerCase();
  if (s === 'classified' || s === 'detected' || s === 'identified') return 'classified';
  if (s === 'unclassified' || s === 'none' || s === 'not_detected') return 'unclassified';
  // Backend /predict/natural-language clarification statuses.
  if (s === 'unspecified' || s === 'unrecognized') return 'unclassified';
  if (s === 'unsupported_by_model') return 'classified'; // cause identified, model cannot score it
  return 'unknown';
}

export function normalizeModelCompatibilityStatus(raw: unknown): ModelCompatibilityStatus {
  if (typeof raw === 'boolean') {
    return raw ? 'supported' : 'unsupported';
  }
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'supported' || s === 'compatible' || s === 'ready' || s === 'available') {
      return 'supported';
    }
    if (s === 'unsupported' || s === 'incompatible' || s === 'unavailable') {
      return 'unsupported';
    }
  }
  return 'unknown';
}

export function mapEntityGroup(rawType: string): NormalizedEntity['group'] {
  const t = rawType.trim().toLowerCase();
  if (t.includes('country') || t === 'gpe' || t === 'nation' || t === 'loc') {
    return 'Countries';
  }
  if (t.includes('port') || t.includes('harbor') || t.includes('terminal')) {
    return 'Ports';
  }
  if (t.includes('route') || t.includes('corridor') || t.includes('lane') || t.includes('canal') || t.includes('strait')) {
    return 'Shipping Routes';
  }
  if (t.includes('industry') || t.includes('sector') || t.includes('commodity') || t.includes('product')) {
    return 'Industries';
  }
  if (t.includes('facility') || t.includes('factory') || t.includes('plant') || t.includes('warehouse')) {
    return 'Facilities';
  }
  if (t.includes('org') || t.includes('company') || t.includes('supplier') || t.includes('carrier')) {
    return 'Organizations';
  }
  if (t.includes('duration') || t.includes('timeframe') || t.includes('period')) {
    return 'Durations';
  }
  if (t.includes('date') || t.includes('time')) {
    return 'Dates';
  }
  return 'Other';
}

export function normalizeDurationValue(rawDuration: unknown): string {
  if (rawDuration === null || rawDuration === undefined) {
    return 'Unknown';
  }
  if (typeof rawDuration === 'number') {
    if (!Number.isFinite(rawDuration) || rawDuration <= 0) return 'Unknown';
    return `${rawDuration} days`;
  }
  if (typeof rawDuration === 'string') {
    const trimmed = rawDuration.trim();
    if (
      !trimmed ||
      trimmed.toLowerCase() === 'none' ||
      trimmed.toLowerCase() === 'null' ||
      trimmed.toLowerCase() === 'n/a' ||
      trimmed.toLowerCase() === 'unknown' ||
      trimmed.toLowerCase() === 'unspecified'
    ) {
      return 'Unknown';
    }
    return trimmed;
  }
  if (typeof rawDuration === 'object') {
    const obj = rawDuration as Record<string, unknown>;
    const status = typeof obj.status === 'string' ? obj.status.toLowerCase() : '';
    if (status === 'missing' || status === 'unknown' || status === 'not_reported') {
      return 'Unknown';
    }
    if (typeof obj.source_text === 'string' && obj.source_text.trim()) {
      if (typeof obj.value_days === 'number' && obj.value_days > 0) {
        return `${obj.source_text.trim()} (${obj.value_days} days)`;
      }
      return obj.source_text.trim();
    }
    if (typeof obj.text === 'string' && obj.text.trim()) return obj.text.trim();
    if (typeof obj.raw === 'string' && obj.raw.trim()) return obj.raw.trim();
    if (typeof obj.value_days === 'number' && obj.value_days > 0) {
      return `${obj.value_days} days`;
    }
    if (typeof obj.value === 'number' && obj.value > 0) {
      const unit = typeof obj.unit === 'string' && obj.unit.trim() ? obj.unit.trim() : 'days';
      return `${obj.value} ${unit}`;
    }
  }
  return 'Unknown';
}

export function normalizeSeverityValue(rawSeverity: unknown): string {
  if (rawSeverity === null || rawSeverity === undefined) return 'Not specified';
  if (typeof rawSeverity === 'number') {
    if (!Number.isFinite(rawSeverity)) return 'Not specified';
    if (rawSeverity >= 4) return `High (${rawSeverity}/5)`;
    if (rawSeverity >= 2.5) return `Medium (${rawSeverity}/5)`;
    return `Low (${rawSeverity}/5)`;
  }
  if (typeof rawSeverity === 'string') {
    const trimmed = rawSeverity.trim();
    if (
      !trimmed ||
      trimmed.toLowerCase() === 'none' ||
      trimmed.toLowerCase() === 'null' ||
      trimmed.toLowerCase() === 'unknown' ||
      trimmed.toLowerCase() === 'not specified' ||
      trimmed.toLowerCase() === 'not_specified' ||
      trimmed.toLowerCase() === 'unspecified'
    ) {
      return 'Not specified';
    }
    return trimmed;
  }
  if (typeof rawSeverity === 'object') {
    const obj = rawSeverity as Record<string, unknown>;
    const status = typeof obj.status === 'string' ? obj.status.toLowerCase() : '';
    const val = obj.value;
    if (
      (val === null || val === undefined) &&
      (!status || status === 'not_specified' || status === 'missing' || status === 'unknown')
    ) {
      return 'Not specified';
    }
    if (typeof val === 'number') {
      if (val >= 4) return `High (${val}/5)`;
      if (val >= 2.5) return `Medium (${val}/5)`;
      return `Low (${val}/5)`;
    }
    if (typeof obj.label === 'string' && obj.label.trim()) return obj.label.trim();
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return String(rawSeverity);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return String(
            obj.evidence ?? obj.label ?? obj.type ?? obj.name ?? obj.text ?? obj.value ?? ''
          ).trim();
        }
        return '';
      })
      .filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function normalizeSingleEntity(item: RawAnalyzeEntity | string, idx: number, forcedGroup?: NormalizedEntity['group']): NormalizedEntity {
  if (typeof item === 'string') {
    return {
      id: `entity-${idx}`,
      text: item,
      group: forcedGroup ?? 'Other',
      rawType: forcedGroup ?? 'Entity',
      resolutionStatus: 'unknown',
      graphNodeId: null,
      candidates: [],
    };
  }

  const text = String(item.text ?? item.name ?? item.value ?? 'Unknown entity').trim();
  const rawType = String(item.type ?? item.entity_type ?? item.label ?? item.category ?? forcedGroup ?? 'Other').trim();
  const group = forcedGroup ?? mapEntityGroup(rawType);

  const rawNodeId = item.graph_node_id ?? item.matched_node_id ?? item.node_id ?? null;
  const graphNodeId = rawNodeId !== null && rawNodeId !== undefined && String(rawNodeId).trim() !== ''
    ? String(rawNodeId)
    : null;

  const rawStatus = item.resolution_status ?? item.status;
  let resolutionStatus = normalizeResolutionStatus(rawStatus);
  if (resolutionStatus === 'unknown' && graphNodeId) {
    resolutionStatus = 'matched';
  }

  const rawCandidates = item.candidate_matches ?? item.candidates ?? [];
  const candidates = Array.isArray(rawCandidates)
    ? rawCandidates.map((cand) => {
        if (typeof cand === 'string') return { name: cand };
        return {
          id: cand.id !== undefined ? String(cand.id) : undefined,
          name: String(cand.name ?? cand.label ?? cand.id ?? 'Candidate'),
          score: typeof cand.score === 'number' ? cand.score : undefined,
        };
      })
    : [];

  return {
    id: `entity-${idx}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    text,
    group,
    rawType,
    resolutionStatus,
    graphNodeId,
    candidates,
  };
}

export function normalizeNlpResponse(
  raw: Record<string, unknown>,
  fallbackInputText: string,
  options?: { isSyntheticSample?: boolean; id?: string; analyzedAt?: string }
): NormalizedNlpAnalysis {
  const entitiesByGroup: Record<NormalizedEntity['group'], NormalizedEntity[]> = {
    Countries: [],
    Ports: [],
    'Shipping Routes': [],
    Industries: [],
    Facilities: [],
    Organizations: [],
    Dates: [],
    Durations: [],
    Other: [],
  };

  // POST /predict/natural-language wraps its parts: scenario, extraction, prediction,
  // nlp (entities + geo) and, when it cannot score the text, message + extracted.
  const nlpObj = asRecord(raw.nlp);
  const scenarioObj = asRecord(raw.scenario);
  const extractionObj = asRecord(raw.extraction);
  const extractedObj = asRecord(raw.extracted);
  const isPredictEnvelope = typeof raw.success === 'boolean';
  const needsClarification = raw.needs_clarification === true || raw.success === false;
  const clarificationMessage =
    typeof raw.message === 'string' && raw.message.trim() ? raw.message.trim() : null;

  const normalizedEntities: NormalizedEntity[] = [];
  const rawEntities = raw.entities ?? nlpObj?.entities;

  if (Array.isArray(rawEntities)) {
    rawEntities.forEach((entry, index) => {
      const entity = normalizeSingleEntity(entry as RawAnalyzeEntity | string, index);
      normalizedEntities.push(entity);
      entitiesByGroup[entity.group].push(entity);
    });
  } else if (rawEntities && typeof rawEntities === 'object') {
    const obj = rawEntities as Record<string, unknown>;
    let counter = 0;
    Object.entries(obj).forEach(([key, val]) => {
      const group = mapEntityGroup(key);
      if (Array.isArray(val)) {
        val.forEach((entry) => {
          const entity = normalizeSingleEntity(entry as RawAnalyzeEntity | string, counter++, group);
          normalizedEntities.push(entity);
          entitiesByGroup[entity.group].push(entity);
        });
      }
    });
  }

  const rawOtherEntities = raw.other_entities ?? nlpObj?.other_entities;
  if (Array.isArray(rawOtherEntities)) {
    rawOtherEntities.forEach((entry, index) => {
      const entity = normalizeSingleEntity(
        entry as RawAnalyzeEntity | string,
        normalizedEntities.length + index
      );
      normalizedEntities.push(entity);
      entitiesByGroup[entity.group].push(entity);
    });
  }

  const disruptionObj =
    raw.disruption_extraction && typeof raw.disruption_extraction === 'object'
      ? (raw.disruption_extraction as Record<string, unknown>)
      : null;

  const eventTypes = toStringArray(
    raw.event_types ??
      disruptionObj?.event_types ??
      disruptionObj?.event_type ??
      scenarioObj?.event_type ??
      extractedObj?.detected_event_types ??
      extractedObj?.event_type
  );
  const eventStatus = normalizeEventStatus(
    raw.event_status ??
      disruptionObj?.event_status ??
      extractedObj?.event_status ??
      (eventTypes.length > 0 ? 'classified' : 'unclassified')
  );
  const eventEvidence = toStringArray(
    raw.event_evidence ?? disruptionObj?.event_evidence ?? disruptionObj?.evidence ?? extractionObj?.event_evidence
  );
  const targetTypes = toStringArray(
    raw.target_types ?? disruptionObj?.target_types ?? disruptionObj?.target_type ?? scenarioObj?.target_type
  );

  let severity = normalizeSeverityValue(raw.severity ?? disruptionObj?.severity ?? scenarioObj?.severity);
  if (extractionObj?.severity_source === 'default_assumption') {
    severity = `${severity} \u2014 assumed default (not stated in text)`;
  }

  let reportedDuration = normalizeDurationValue(
    raw.duration ?? disruptionObj?.duration ?? scenarioObj?.duration_days
  );
  if (typeof scenarioObj?.duration_days === 'number') {
    if (extractionObj?.duration_source === 'default_assumption') {
      reportedDuration = `Not stated (model assumed ${scenarioObj.duration_days} days)`;
    } else if (typeof extractionObj?.duration_evidence === 'string' && extractionObj.duration_evidence) {
      const evidence = extractionObj.duration_evidence.trim();
      const days = `${scenarioObj.duration_days} days`;
      reportedDuration = evidence.toLowerCase().replace(/\s+/g, ' ') === days ? days : `${evidence} (${days})`;
    }
  }

  const compatRaw = raw.model_compatibility ?? disruptionObj?.model_compatibility;
  let compatStatus: ModelCompatibilityStatus = 'unknown';
  let compatReason = 'Model compatibility status was not provided by the backend response.';
  let supportedEventTypes: string[] = [];
  let supportedTargetTypes: string[] = [];

  if (compatRaw && typeof compatRaw === 'object') {
    const cObj = compatRaw as Record<string, unknown>;
    compatStatus = normalizeModelCompatibilityStatus(
      cObj.status ?? cObj.compatible ?? cObj.is_supported ?? cObj.supported
    );
    if (typeof cObj.note === 'string' && cObj.note.trim()) {
      compatReason = cObj.note.trim();
    } else if (typeof cObj.reason === 'string' && cObj.reason.trim()) {
      compatReason = cObj.reason.trim();
    } else if (typeof cObj.message === 'string' && cObj.message.trim()) {
      compatReason = cObj.message.trim();
    } else if (compatStatus === 'supported') {
      compatReason = 'Event and target entities match experimental GNN training schema.';
    } else if (compatStatus === 'unsupported') {
      compatReason = 'This event category or target entity type is outside the current experimental GNN training boundary.';
    }
    supportedEventTypes = toStringArray(cObj.supported_event_types);
    supportedTargetTypes = toStringArray(cObj.supported_target_types);
  } else if (compatRaw !== undefined) {
    compatStatus = normalizeModelCompatibilityStatus(compatRaw);
    if (compatStatus === 'unsupported') {
      compatReason = 'Backend flagged this scenario as unsupported by the current GNN model.';
    } else if (compatStatus === 'supported') {
      compatReason = 'Backend confirmed compatibility with the experimental GNN model.';
    }
  }

  if (compatRaw === undefined && isPredictEnvelope) {
    supportedEventTypes = toStringArray(extractedObj?.supported_event_types);
    if (raw.success === true) {
      compatStatus = 'supported';
      compatReason = 'Event and target were resolved to the experimental GNN training schema.';
    } else if (extractedObj?.event_status === 'unsupported_by_model') {
      compatStatus = 'unsupported';
      compatReason = clarificationMessage ?? 'This event type is outside the current GNN training boundary.';
    } else if (clarificationMessage) {
      compatReason = clarificationMessage;
    }
  }

  let prediction: ImpactPredictionData | null = null;
  const rawPredSource =
    raw.prediction && typeof raw.prediction === 'object'
      ? (raw.prediction as Record<string, unknown>)
      : Array.isArray(raw.predictions) ||
        Array.isArray(raw.affected_industries) ||
        Array.isArray(raw.impacted_industries) ||
        Array.isArray(raw.results)
      ? raw
      : null;

  if (rawPredSource) {
    const pObj = rawPredSource;
    const rawIndList =
      pObj.affected_industries ??
      pObj.impacted_industries ??
      pObj.predictions ??
      pObj.results ??
      [];

    const allIndustries = Array.isArray(rawIndList)
      ? rawIndList.map((ind) => {
          const iObj = (ind ?? {}) as Record<string, unknown>;
          const rawProb = Number(
            iObj.impact_probability ?? iObj.probability ?? iObj.impact_score ?? iObj.score ?? 0
          );
          const normalizedProb = rawProb > 1 && rawProb <= 100 ? rawProb / 100 : rawProb;
          return {
            industryId: iObj.industry_id
              ? String(iObj.industry_id)
              : iObj.node_id
              ? String(iObj.node_id)
              : iObj.id
              ? String(iObj.id)
              : undefined,
            industryName: String(
              iObj.industry_name ?? iObj.name ?? iObj.label ?? iObj.industry ?? 'Unknown Industry'
            ),
            impactProbability: normalizedProb,
            estimatedDelayDays:
              typeof iObj.estimated_delay_days === 'number'
                ? iObj.estimated_delay_days
                : typeof iObj.delay_days === 'number'
                ? iObj.delay_days
                : typeof iObj.predicted_delay_days === 'number'
                ? iObj.predicted_delay_days
                : null,
            propagationDepth: Number(
              iObj.propagation_depth ?? iObj.depth ?? iObj.hop ?? iObj.predicted_propagation_hops ?? 1
            ),
            affected: typeof iObj.affected === 'boolean' ? iObj.affected : undefined,
            downstreamNodes: Array.isArray(iObj.downstream_nodes)
              ? iObj.downstream_nodes.map(String)
              : undefined,
          };
        })
      : [];
    // The backend scores every industry and returns the top_k by probability.
    // Only those it flags as affected (probability >= 0.5) are "affected industries".
    const affectedIndustries = allIndustries.filter((ind) => ind.affected !== false);
    const summaryObj = asRecord(pObj.summary);
    const predScenario = asRecord(pObj.scenario);

    const warnings = toStringArray(pObj.warnings ?? raw.warnings ?? extractionObj?.warnings);
    const explicitUnsupported =
      pObj.status === 'unsupported' || compatStatus === 'unsupported';

    prediction = {
      available: Boolean(pObj.available ?? affectedIndustries.length > 0),
      isExperimentalSynthetic: Boolean(
        options?.isSyntheticSample ||
          pObj.is_synthetic ||
          pObj.data_provenance === 'synthetic_training_data'
      ),
      predictionStatus: explicitUnsupported
        ? 'unsupported'
        : affectedIndustries.length > 0
        ? 'available'
        : 'unavailable',
      statusReason: String(
        pObj.reason ??
          pObj.message ??
          (affectedIndustries.length > 0
            ? 'Experimental GNN prediction payload returned by backend.'
            : 'No GNN prediction returned for this event.')
      ),
      originalDisruption: eventTypes[0] ?? 'Unspecified Event',
      targetEntity: String(
        pObj.target_entity ??
          extractionObj?.target_name ??
          normalizedEntities.find((e) => e.resolutionStatus === 'matched')?.text ??
          'Not specified'
      ),
      targetType: String(
        pObj.target_type ?? scenarioObj?.target_type ?? predScenario?.target_type ?? targetTypes[0] ?? 'Not specified'
      ),
      eventCategory: eventTypes[0] ?? 'Unclassified',
      reportedDuration,
      modelEstimatedDurationDays:
        typeof pObj.estimated_impact_duration_days === 'number'
          ? pObj.estimated_impact_duration_days
          : typeof pObj.estimated_delay_days === 'number'
          ? pObj.estimated_delay_days
          : null,
      propagationDepth:
        typeof pObj.propagation_depth === 'number'
          ? pObj.propagation_depth
          : affectedIndustries.length > 0
          ? Math.max(0, ...affectedIndustries.map((a) => a.propagationDepth))
          : null,
      totalIndustries:
        typeof summaryObj?.total_industries === 'number' ? summaryObj.total_industries : undefined,
      predictedAffectedCount:
        typeof summaryObj?.predicted_affected_industries === 'number'
          ? summaryObj.predicted_affected_industries
          : undefined,
      affectedIndustries,
      affectedNodeIds: Array.isArray(pObj.affected_node_ids)
        ? pObj.affected_node_ids.map(String)
        : affectedIndustries
            .map((a) => a.industryId)
            .filter((id): id is string => Boolean(id))
            // GET /graph ids look like "Industry:IND_AGRI"; predictions return "IND_AGRI".
            .map((id) => (isPredictEnvelope && !id.includes(':') ? `Industry:${id}` : id)),
      warnings,
      dependencyPaths: Array.isArray(pObj.dependency_paths)
        ? pObj.dependency_paths.map((dp) => {
            const dObj = dp as Record<string, unknown>;
            return {
              from: String(dObj.from ?? ''),
              to: String(dObj.to ?? ''),
              relationship: String(dObj.relationship ?? 'SUPPLIES'),
              probability: typeof dObj.probability === 'number' ? dObj.probability : undefined,
            };
          })
        : [],
    };
  }

  if (!prediction && needsClarification) {
    prediction = {
      available: false,
      predictionStatus: compatStatus === 'unsupported' ? 'unsupported' : 'unavailable',
      statusReason:
        clarificationMessage ?? 'The backend could not build a scoreable scenario from this text.',
      originalDisruption: eventTypes[0] ?? 'Unspecified Event',
      targetEntity: 'Not specified',
      targetType: 'Not specified',
      eventCategory: eventTypes[0] ?? 'Unclassified',
      reportedDuration,
      modelEstimatedDurationDays: null,
      propagationDepth: null,
      affectedIndustries: [],
      affectedNodeIds: [],
      warnings: [],
      dependencyPaths: [],
    };
  }

  const entityCount =
    typeof raw.entity_count === 'number' ? raw.entity_count : normalizedEntities.length;

  return {
    id: options?.id ?? `analysis-${Date.now()}`,
    analyzedAt: options?.analyzedAt ?? new Date().toISOString(),
    isSyntheticSample: Boolean(options?.isSyntheticSample),
    inputText: typeof raw.input_text === 'string' && raw.input_text ? raw.input_text : fallbackInputText,
    entityCount,
    entities: normalizedEntities,
    entitiesByGroup: { ...EMPTY_ENTITY_GROUPS, ...entitiesByGroup },
    disruptionExtraction: {
      eventTypes,
      eventStatus,
      eventEvidence,
      targetTypes,
      severity,
      reportedDuration,
      rawDisruptionExtraction: disruptionObj,
    },
    modelCompatibility: {
      status: compatStatus,
      reason: compatReason,
      supportedEventTypes,
      supportedTargetTypes,
      raw: compatRaw,
    },
    prediction,
    rawResponse: raw,
  };
}

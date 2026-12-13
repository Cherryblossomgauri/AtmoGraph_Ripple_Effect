import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiRequestError, atmographApi, DEFAULT_API_BASE_URL } from '../services/apiClient';
import {
  generateSyntheticNlpSample,
  getSyntheticGraphSample,
  getSyntheticGraphSchema,
  getSyntheticGraphStats,
} from '../services/syntheticSample';
import {
  DisruptionRecord,
  NewsEventRecord,
  GraphData,
  GraphSchema,
  GraphStats,
  NavPageId,
  NormalizedNlpAnalysis,
  PredictNaturalLanguageOptions,
  PrimaryTabId,
  ServiceEndpointHealth,
  SystemHealthState,
  ThemeMode,
} from '../types/atmograph';
import { deriveDisruptionsFromGraph, deriveDisruptionsFromNewsEvents } from '../utils/graphUtils';

const STORAGE_API_URL_KEY = 'atmograph_api_base_url_v2';
const STORAGE_NLP_HISTORY_KEY = 'atmograph_nlp_history';
const STORAGE_THEME_KEY = 'atmograph_theme_mode';

const INITIAL_ENDPOINT_HEALTH: ServiceEndpointHealth = {
  reachable: false,
  statusText: 'Not checked',
  latencyMs: null,
  payload: null,
  error: null,
};

export function resolvePrimaryTab(page: NavPageId): PrimaryTabId {
  switch (page) {
    case 'overview':
    case 'disruption-monitor':
      return 'overview';
    case 'news-nlp':
    case 'impact-prediction':
      return 'intelligence';
    case 'graph-explorer':
    case 'entities-network':
      return 'network';
    case 'reports-analytics':
    case 'settings-health':
      return 'reports';
  }
}

const SECTION_ANCHOR_BY_PAGE: Record<NavPageId, string> = {
  overview: 'section-overview',
  'disruption-monitor': 'section-disruptions',
  'news-nlp': 'section-nlp',
  'impact-prediction': 'section-prediction',
  'graph-explorer': 'section-graph',
  'entities-network': 'section-entities',
  'reports-analytics': 'section-reports',
  'settings-health': 'section-health',
};

interface AtmoGraphContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;

  activePage: NavPageId;
  activeTab: PrimaryTabId;
  setActivePage: (page: NavPageId) => void;
  setActiveTab: (tab: PrimaryTabId) => void;

  apiBaseUrl: string;
  updateApiBaseUrl: (url: string) => void;

  isSyntheticPreview: boolean;
  setSyntheticPreview: (enabled: boolean) => void;

  systemHealth: SystemHealthState;
  refreshBackendData: (includeFullProbe?: boolean) => Promise<void>;

  graphData: GraphData;
  graphStats: GraphStats | null;
  graphSchema: GraphSchema | null;
  graphLoading: boolean;
  graphError: string | null;

  disruptions: DisruptionRecord[];
  selectedDisruptionId: string | null;
  setSelectedDisruptionId: (id: string | null) => void;

  /** Rows from GET /news/events (backend live RSS ingestion). */
  newsEvents: NewsEventRecord[];
  newsEventsLoading: boolean;
  newsEventsError: string | null;
  refreshNewsEvents: () => Promise<void>;

  focusedGraphNodeIds: string[];
  selectedGraphNodeId: string | null;
  setSelectedGraphNodeId: (id: string | null) => void;
  openInGraphExplorer: (nodeIds: string[]) => void;

  nlpHistory: NormalizedNlpAnalysis[];
  activeAnalysis: NormalizedNlpAnalysis | null;
  setActiveAnalysis: (analysis: NormalizedNlpAnalysis | null) => void;
  analyzingNlp: boolean;
  predictingImpact: boolean;
  nlpError: string | null;
  runNlpAnalysis: (text: string) => Promise<NormalizedNlpAnalysis | null>;
  runNaturalLanguagePrediction: (
    text: string,
    options?: PredictNaturalLanguageOptions
  ) => Promise<NormalizedNlpAnalysis | null>;
  openImpactPredictionForAnalysis: (analysis: NormalizedNlpAnalysis) => void;
  clearNlpHistory: () => void;
}

const AtmoGraphContext = createContext<AtmoGraphContextValue | null>(null);

function loadStoredTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  } catch {
    return 'dark';
  }
}

function loadStoredApiUrl(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_API_URL_KEY);
    return saved && /^https?:\/\//i.test(saved.trim())
      ? saved.trim()
      : DEFAULT_API_BASE_URL;
  } catch {
    return DEFAULT_API_BASE_URL;
  }
}

function loadStoredNlpHistory(): NormalizedNlpAnalysis[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_NLP_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const AtmoGraphProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(loadStoredTheme);
  const [activePage, setActivePageState] = useState<NavPageId>('overview');
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(loadStoredApiUrl);
  const [isSyntheticPreview, setIsSyntheticPreview] = useState<boolean>(false);

  const [systemHealth, setSystemHealth] = useState<SystemHealthState>({
    apiBaseUrl: loadStoredApiUrl(),
    lastCheckedAt: null,
    checking: false,
    root: INITIAL_ENDPOINT_HEALTH,
    health: INITIAL_ENDPOINT_HEALTH,
    graphHealth: INITIAL_ENDPOINT_HEALTH,
    nlpStatus: INITIAL_ENDPOINT_HEALTH,
  });

  const [liveGraphData, setLiveGraphData] = useState<GraphData>({ nodes: [], edges: [] });
  const [liveGraphStats, setLiveGraphStats] = useState<GraphStats | null>(null);
  const [liveGraphSchema, setLiveGraphSchema] = useState<GraphSchema | null>(null);
  const [graphLoading, setGraphLoading] = useState<boolean>(false);
  const [graphError, setGraphError] = useState<string | null>(null);

  const [selectedDisruptionId, setSelectedDisruptionId] = useState<string | null>(null);
  const [newsEvents, setNewsEvents] = useState<NewsEventRecord[]>([]);
  const [newsEventsLoading, setNewsEventsLoading] = useState<boolean>(false);
  const [newsEventsError, setNewsEventsError] = useState<string | null>(null);
  const [focusedGraphNodeIds, setFocusedGraphNodeIds] = useState<string[]>([]);
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<string | null>(null);

  const [nlpHistory, setNlpHistory] = useState<NormalizedNlpAnalysis[]>(loadStoredNlpHistory);
  const [activeAnalysis, setActiveAnalysis] = useState<NormalizedNlpAnalysis | null>(() => {
    const initial = loadStoredNlpHistory();
    return initial.length > 0 ? initial[0] : null;
  });
  const [analyzingNlp, setAnalyzingNlp] = useState<boolean>(false);
  const [predictingImpact, setPredictingImpact] = useState<boolean>(false);
  const [nlpError, setNlpError] = useState<string | null>(null);

  useEffect(() => {
    const rootEl = document.documentElement;
    rootEl.classList.toggle('dark', theme === 'dark');
    rootEl.style.colorScheme = theme;
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const activeTab = useMemo(() => resolvePrimaryTab(activePage), [activePage]);

  const scrollToSection = useCallback((page: NavPageId) => {
    const isPrimarySection =
      page === 'overview' ||
      page === 'news-nlp' ||
      page === 'graph-explorer' ||
      page === 'reports-analytics';

    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        if (isPrimarySection) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        const targetId = SECTION_ANCHOR_BY_PAGE[page];
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 60);
    });
  }, []);

  const setActivePage = useCallback(
    (page: NavPageId) => {
      setActivePageState(page);
      scrollToSection(page);
    },
    [scrollToSection]
  );

  const setActiveTab = useCallback(
    (tab: PrimaryTabId) => {
      const mapping: Record<PrimaryTabId, NavPageId> = {
        overview: 'overview',
        intelligence: 'news-nlp',
        network: 'graph-explorer',
        reports: 'reports-analytics',
      };
      const targetPage = mapping[tab];
      setActivePageState(targetPage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const pushToHistory = useCallback((result: NormalizedNlpAnalysis) => {
    setActiveAnalysis(result);
    setNlpHistory((prev) => {
      const next = [result, ...prev].slice(0, 20);
      try {
        window.localStorage.setItem(STORAGE_NLP_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const refreshBackendData = useCallback(
    async (includeFullProbe = false) => {
      const targetUrl = apiBaseUrl;
      setSystemHealth((prev) => ({ ...prev, apiBaseUrl: targetUrl, checking: true }));
      setGraphLoading(true);
      setGraphError(null);

      // Gentle sequential probe first so we don't burst free-tier Render workers
      const healthRes = await atmographApi.checkHealth(targetUrl);
      const rootRes = includeFullProbe
        ? await atmographApi.checkRoot(targetUrl)
        : healthRes.reachable
        ? { ...healthRes, statusText: 'Running' }
        : await atmographApi.checkRoot(targetUrl);

      const graphHealthRes = includeFullProbe
        ? await atmographApi.checkGraphHealth(targetUrl)
        : healthRes;

      const nlpStatusRes = includeFullProbe
        ? await atmographApi.checkNlpStatus(targetUrl)
        : systemHealth.nlpStatus;

      const anyReachable = rootRes.reachable || healthRes.reachable || graphHealthRes.reachable;

      setSystemHealth({
        apiBaseUrl: targetUrl,
        lastCheckedAt: new Date().toISOString(),
        checking: false,
        root: rootRes,
        health: healthRes,
        graphHealth: graphHealthRes,
        nlpStatus: nlpStatusRes,
      });

      if (!anyReachable) {
        setLiveGraphData({ nodes: [], edges: [] });
        setLiveGraphStats(null);
        setLiveGraphSchema(null);
        setGraphError(
          healthRes.error || rootRes.error || `FastAPI backend is unreachable at ${targetUrl}.`
        );
        setGraphLoading(false);
        return;
      }

      try {
        const graphRes = await atmographApi.fetchGraph(targetUrl);
        setLiveGraphData(graphRes);
      } catch (err) {
        setGraphError(
          err instanceof Error ? err.message : 'Failed to retrieve /graph from backend.'
        );
      } finally {
        setGraphLoading(false);
      }

      try {
        const statsRes = await atmographApi.fetchGraphStats(targetUrl);
        setLiveGraphStats(statsRes);
      } catch {
        // non-fatal
      }

      try {
        const schemaRes = await atmographApi.fetchGraphSchema(targetUrl);
        setLiveGraphSchema(schemaRes);
      } catch {
        // non-fatal
      }
    },
    [apiBaseUrl]
  );

  useEffect(() => {
    void refreshBackendData(false);
  }, [refreshBackendData]);

  const refreshNewsEvents = useCallback(async () => {
    setNewsEventsLoading(true);
    try {
      const rows = await atmographApi.fetchNewsEvents(apiBaseUrl, { limit: 50 });
      setNewsEvents(rows);
      setNewsEventsError(null);
    } catch (err) {
      setNewsEvents([]);
      // 404 = backend deployed without the ingestion module; not a failure of the app.
      setNewsEventsError(
        err instanceof ApiRequestError && err.status === 404
          ? 'Not enabled on this backend (GET /news/events not found).'
          : err instanceof Error
          ? err.message
          : 'Could not load /news/events.'
      );
    } finally {
      setNewsEventsLoading(false);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    if (isSyntheticPreview) return;
    void refreshNewsEvents();
    const timer = window.setInterval(() => void refreshNewsEvents(), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refreshNewsEvents, isSyntheticPreview]);

  const updateApiBaseUrl = useCallback((url: string) => {
    const normalized = url.trim() || DEFAULT_API_BASE_URL;
    setApiBaseUrl(normalized);
    try {
      window.localStorage.setItem(STORAGE_API_URL_KEY, normalized);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setSyntheticPreview = useCallback((enabled: boolean) => {
    setIsSyntheticPreview(enabled);
    setFocusedGraphNodeIds([]);
    setSelectedGraphNodeId(null);
  }, []);

  const graphData = useMemo(() => {
    return isSyntheticPreview ? getSyntheticGraphSample() : liveGraphData;
  }, [isSyntheticPreview, liveGraphData]);

  const graphStats = useMemo(() => {
    return isSyntheticPreview ? getSyntheticGraphStats() : liveGraphStats;
  }, [isSyntheticPreview, liveGraphStats]);

  const graphSchema = useMemo(() => {
    return isSyntheticPreview ? getSyntheticGraphSchema() : liveGraphSchema;
  }, [isSyntheticPreview, liveGraphSchema]);

  const disruptions = useMemo(() => {
    const graphDisruptions = deriveDisruptionsFromGraph(
      graphData,
      isSyntheticPreview ? 'synthetic-sample' : 'graph'
    );
    const sessionNlpDisruptions: DisruptionRecord[] = nlpHistory
      .filter((item) => item.disruptionExtraction.eventTypes.length > 0)
      .map((item) => {
        const primaryCountry = item.entitiesByGroup.Countries[0]?.text ?? 'Unknown';
        const primaryTarget =
          item.entitiesByGroup.Ports[0]?.text ??
          item.entitiesByGroup.Industries[0]?.text ??
          item.entitiesByGroup['Shipping Routes'][0]?.text ??
          primaryCountry;
        return {
          id: `nlp-${item.id}`,
          title: `${item.disruptionExtraction.eventTypes[0]} — ${primaryTarget}`,
          category: item.disruptionExtraction.eventTypes[0],
          eventType: item.disruptionExtraction.eventTypes.join(', '),
          severity: item.disruptionExtraction.severity,
          status: item.isSyntheticSample ? 'Synthetic NLP Sample' : 'NLP Extracted',
          country: primaryCountry,
          targetName: primaryTarget,
          targetType: item.disruptionExtraction.targetTypes[0] ?? 'Unknown',
          reportedDuration: item.disruptionExtraction.reportedDuration,
          date: item.analyzedAt.slice(0, 10),
          evidence:
            item.disruptionExtraction.eventEvidence[0] ?? item.inputText.slice(0, 140),
          affectedNodeIds: item.entities
            .map((e) => e.graphNodeId)
            .filter((id): id is string => Boolean(id)),
          source: item.isSyntheticSample ? 'synthetic-sample' : 'nlp-session',
        };
      });

    const liveNewsDisruptions = isSyntheticPreview
      ? []
      : deriveDisruptionsFromNewsEvents(newsEvents, graphData);

    return [...graphDisruptions, ...liveNewsDisruptions, ...sessionNlpDisruptions];
  }, [graphData, isSyntheticPreview, nlpHistory, newsEvents]);

  const runNlpAnalysis = useCallback(
    async (text: string): Promise<NormalizedNlpAnalysis | null> => {
      const trimmed = text.trim();
      if (!trimmed) {
        setNlpError('Please enter or select a news article or disruption description before analyzing.');
        return null;
      }

      setAnalyzingNlp(true);
      setNlpError(null);

      try {
        const result = isSyntheticPreview
          ? generateSyntheticNlpSample(trimmed)
          : await atmographApi.analyzeNews(apiBaseUrl, trimmed);

        pushToHistory(result);
        return result;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reach /analyze on the FastAPI backend.';
        setNlpError(message);
        return null;
      } finally {
        setAnalyzingNlp(false);
      }
    },
    [apiBaseUrl, isSyntheticPreview, pushToHistory]
  );

  const runNaturalLanguagePrediction = useCallback(
    async (
      text: string,
      options: PredictNaturalLanguageOptions = { topK: 10, allowProxyEvents: true }
    ): Promise<NormalizedNlpAnalysis | null> => {
      const trimmed = text.trim();
      if (!trimmed) {
        setNlpError('Please provide disruption text to run GNN impact prediction.');
        return null;
      }

      setPredictingImpact(true);
      setNlpError(null);

      try {
        const result = isSyntheticPreview
          ? generateSyntheticNlpSample(trimmed)
          : await atmographApi.predictNaturalLanguage(apiBaseUrl, trimmed, options);

        pushToHistory(result);
        return result;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reach /predict/natural-language on the FastAPI backend.';
        setNlpError(message);
        return null;
      } finally {
        setPredictingImpact(false);
      }
    },
    [apiBaseUrl, isSyntheticPreview, pushToHistory]
  );

  const openInGraphExplorer = useCallback(
    (nodeIds: string[]) => {
      setFocusedGraphNodeIds(nodeIds);
      setSelectedGraphNodeId(nodeIds[0] ?? null);
      setActivePage('graph-explorer');
    },
    [setActivePage]
  );

  const openImpactPredictionForAnalysis = useCallback(
    (analysis: NormalizedNlpAnalysis) => {
      setActiveAnalysis(analysis);
      setActivePage('impact-prediction');
    },
    [setActivePage]
  );

  const clearNlpHistory = useCallback(() => {
    setNlpHistory([]);
    setActiveAnalysis(null);
    try {
      window.localStorage.removeItem(STORAGE_NLP_HISTORY_KEY);
    } catch {
      // ignore
    }
  }, []);

  const value: AtmoGraphContextValue = {
    theme,
    setTheme,
    toggleTheme,
    activePage,
    activeTab,
    setActivePage,
    setActiveTab,
    apiBaseUrl,
    updateApiBaseUrl,
    isSyntheticPreview,
    setSyntheticPreview,
    systemHealth,
    refreshBackendData,
    graphData,
    graphStats,
    graphSchema,
    graphLoading,
    graphError,
    disruptions,
    selectedDisruptionId,
    setSelectedDisruptionId,
    newsEvents,
    newsEventsLoading,
    newsEventsError,
    refreshNewsEvents,
    focusedGraphNodeIds,
    selectedGraphNodeId,
    setSelectedGraphNodeId,
    openInGraphExplorer,
    nlpHistory,
    activeAnalysis,
    setActiveAnalysis,
    analyzingNlp,
    predictingImpact,
    nlpError,
    runNlpAnalysis,
    runNaturalLanguagePrediction,
    openImpactPredictionForAnalysis,
    clearNlpHistory,
  };

  return <AtmoGraphContext.Provider value={value}>{children}</AtmoGraphContext.Provider>;
};

export function useAtmoGraphStore(): AtmoGraphContextValue {
  const ctx = useContext(AtmoGraphContext);
  if (!ctx) {
    throw new Error('useAtmoGraphStore must be used inside AtmoGraphProvider');
  }
  return ctx;
}

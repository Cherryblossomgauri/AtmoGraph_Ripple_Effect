import {
  GraphData,
  GraphSchema,
  GraphStats,
  NewsEventRecord,
  NormalizedNlpAnalysis,
  PredictNaturalLanguageOptions,
  ServiceEndpointHealth,
} from '../types/atmograph';
import { normalizeGraphPayload, normalizeGraphSchema, normalizeGraphStats } from '../utils/graphUtils';
import { formatErrorDetail } from '../utils/errorUtils';
import { normalizeNlpResponse } from '../utils/nlpNormalizer';

const ENV_API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim();
export const DEFAULT_API_BASE_URL =
  ENV_API_BASE_URL && /^https?:\/\//i.test(ENV_API_BASE_URL)
    ? ENV_API_BASE_URL
    : 'https://atmograph-ripple-effect.onrender.com';

const REQUEST_TIMEOUT_MS = 65000;

export class ApiRequestError extends Error {
  status?: number;
  endpoint: string;

  constructor(message: string, endpoint: string, status?: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.endpoint = endpoint;
    this.status = status;
  }
}

// The Express proxy (server.ts) exists only when the app is served by `npm start`.
// On a static host (Vercel, Netlify, Render static site) POST /api/fastapi returns
// 404/405 with an HTML body; remember that and call the API directly (needs CORS).
let proxyUnavailable = false;

function isLocalhostTarget(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

async function fetchJsonWithTiming(
  baseUrl: string,
  path: string,
  init?: RequestInit
): Promise<{ data: Record<string, unknown>; latencyMs: number }> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const start = performance.now();

  try {
    const useServerProxy = !isLocalhostTarget(cleanBase) && !proxyUnavailable;
    let response: Response | undefined;

    if (useServerProxy) {
      let parsedBody: unknown = undefined;
      if (typeof init?.body === 'string') {
        try {
          parsedBody = JSON.parse(init.body);
        } catch {
          parsedBody = init.body;
        }
      }
      response = await fetch('/api/fastapi', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl: cleanBase,
          path,
          method: init?.method ?? 'GET',
          body: parsedBody,
        }),
      });
      const proxyType = response.headers.get('content-type') || '';
      if (
        (response.status === 404 || response.status === 405 || response.status === 501) &&
        !proxyType.includes('application/json')
      ) {
        proxyUnavailable = true;
        response = undefined;
      }
    }

    if (!response) {
      const headers: Record<string, string> = {};
      if (init?.body) {
        headers['Content-Type'] = 'application/json';
      }
      response = await fetch(`${cleanBase}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          ...headers,
          ...(init?.headers as Record<string, string> | undefined),
        },
      });
    }

    const latencyMs = Math.round(performance.now() - start);
    const contentType = response.headers.get('content-type') || '';

    if (!response.ok) {
      let detail = response.statusText;
      if (contentType.includes('application/json')) {
        try {
          const errJson = await response.json();
          detail = formatErrorDetail(errJson.detail ?? errJson.message, response.statusText);
        } catch {
          // ignore
        }
      } else if (response.status === 429) {
        detail = 'Rate limited by hosting edge (HTTP 429). Please retry in a few seconds.';
      } else if (response.status === 502 || response.status === 503) {
        detail = 'Backend service is waking up or temporarily unavailable.';
      }
      throw new ApiRequestError(
        `HTTP ${response.status}: ${detail || 'Request failed'}`,
        path,
        response.status
      );
    }

    if (!contentType.includes('application/json')) {
      throw new ApiRequestError(
        'Backend returned a non-JSON response (service may still be starting up).',
        path,
        response.status
      );
    }

    const parsed = (await response.json()) as Record<string, unknown>;
    return { data: parsed, latencyMs };
  } catch (err) {
    if (err instanceof ApiRequestError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiRequestError(`Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, path);
    }
    throw new ApiRequestError(
      err instanceof Error ? err.message : 'Network error connecting to backend',
      path
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probeEndpoint(
  baseUrl: string,
  path: string
): Promise<ServiceEndpointHealth> {
  try {
    const { data, latencyMs } = await fetchJsonWithTiming(baseUrl, path);
    const statusValue =
      typeof data.status === 'string'
        ? data.status
        : data.connected === true || data.ok === true
        ? 'Healthy'
        : 'Reachable';
    return {
      reachable: true,
      statusText: statusValue,
      latencyMs,
      payload: data,
      error: null,
    };
  } catch (err) {
    return {
      reachable: false,
      statusText: 'Unreachable',
      latencyMs: null,
      payload: null,
      error: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}

export const atmographApi = {
  checkRoot: (baseUrl: string) => probeEndpoint(baseUrl, '/'),
  checkHealth: (baseUrl: string) => probeEndpoint(baseUrl, '/health'),
  checkGraphHealth: (baseUrl: string) => probeEndpoint(baseUrl, '/graph/health'),
  checkNlpStatus: (baseUrl: string) => probeEndpoint(baseUrl, '/nlp/status'),

  async fetchGraph(baseUrl: string): Promise<GraphData> {
    const { data } = await fetchJsonWithTiming(baseUrl, '/graph');
    return normalizeGraphPayload(data);
  },

  async fetchNewsEvents(
    baseUrl: string,
    options: { limit?: number; status?: string } = {}
  ): Promise<NewsEventRecord[]> {
    const params = new URLSearchParams();
    params.set('limit', String(options.limit ?? 50));
    if (options.status) params.set('status', options.status);
    const { data } = await fetchJsonWithTiming(baseUrl, `/news/events?${params.toString()}`);
    return Array.isArray(data.events) ? (data.events as NewsEventRecord[]) : [];
  },

  async fetchGraphStats(baseUrl: string): Promise<GraphStats> {
    const { data } = await fetchJsonWithTiming(baseUrl, '/graph/stats');
    return normalizeGraphStats(data);
  },

  async fetchGraphSchema(baseUrl: string): Promise<GraphSchema> {
    const { data } = await fetchJsonWithTiming(baseUrl, '/graph/schema');
    return normalizeGraphSchema(data);
  },

  async analyzeNews(baseUrl: string, text: string): Promise<NormalizedNlpAnalysis> {
    const { data } = await fetchJsonWithTiming(baseUrl, '/analyze', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
    return normalizeNlpResponse(data, text, { isSyntheticSample: false });
  },

  async parseDisruption(baseUrl: string, text: string): Promise<NormalizedNlpAnalysis> {
    const { data } = await fetchJsonWithTiming(baseUrl, '/disruptions/parse', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
    return normalizeNlpResponse(data, text, { isSyntheticSample: false });
  },

  async predictNaturalLanguage(
    baseUrl: string,
    text: string,
    options: PredictNaturalLanguageOptions = { topK: 10, allowProxyEvents: true }
  ): Promise<NormalizedNlpAnalysis> {
    const { data } = await fetchJsonWithTiming(baseUrl, '/predict/natural-language', {
      method: 'POST',
      body: JSON.stringify({
        text,
        top_k: options.topK,
        allow_proxy_events: options.allowProxyEvents,
      }),
    });
    return normalizeNlpResponse(data, text, { isSyntheticSample: false });
  },
};

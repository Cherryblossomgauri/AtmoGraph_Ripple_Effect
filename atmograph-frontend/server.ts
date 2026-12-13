import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_FASTAPI_PATHS = new Set([
  '/',
  '/health',
  '/graph/health',
  '/graph',
  '/graph/stats',
  '/graph/schema',
  '/nlp/status',
  '/analyze',
  '/disruptions/parse',
  '/predict/natural-language',
  '/news/events',
]);

function isBlockedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::' ||
    lower === '::1' ||
    lower === 'metadata.google.internal' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.local')
  ) {
    return true;
  }
  if (/^127\./.test(lower) || /^169\.254\./.test(lower) || /^0\./.test(lower)) return true;
  if (/^10\./.test(lower) || /^192\.168\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;
  if (/^f[cd][0-9a-f]{2}:/.test(lower) || /^fe80:/.test(lower)) return true; // IPv6 ULA / link-local
  return false;
}

// Optional lock-down for production: FASTAPI_PROXY_ALLOWED_HOSTS=my-api.onrender.com
// When set, the proxy only forwards to those hostnames.
const PROXY_ALLOWED_HOSTS = (process.env.FASTAPI_PROXY_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  // Server-side proxy to AtmoGraph FastAPI backend to avoid browser CORS blocks
  app.post('/api/fastapi', async (req, res) => {
    const { targetUrl, path: apiPath, method = 'GET', body } = req.body ?? {};

    if (typeof targetUrl !== 'string' || typeof apiPath !== 'string') {
      res.status(400).json({ detail: 'Missing targetUrl or path' });
      return;
    }

    // Validate only the path part; GET /news/events?limit=50 carries a query string.
    let pathname: string;
    let search: string;
    try {
      const parsedPath = new URL(apiPath, 'http://placeholder.invalid');
      pathname = parsedPath.pathname;
      search = parsedPath.search;
    } catch {
      res.status(400).json({ detail: 'Invalid path' });
      return;
    }
    if (!apiPath.startsWith('/') || apiPath.startsWith('//') || !ALLOWED_FASTAPI_PATHS.has(pathname)) {
      res.status(400).json({ detail: `Disallowed FastAPI path: ${pathname}` });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(targetUrl);
    } catch {
      res.status(400).json({ detail: 'Invalid targetUrl' });
      return;
    }

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      res.status(400).json({ detail: 'Only HTTP/HTTPS targets are allowed' });
      return;
    }

    if (
      PROXY_ALLOWED_HOSTS.length > 0 &&
      !PROXY_ALLOWED_HOSTS.includes(parsedUrl.hostname.toLowerCase())
    ) {
      res.status(403).json({ detail: 'Target host is not in FASTAPI_PROXY_ALLOWED_HOSTS' });
      return;
    }

    if (isBlockedPrivateHost(parsedUrl.hostname)) {
      res.status(403).json({ detail: 'Blocked private host target' });
      return;
    }

    const normalizedMethod = String(method).toUpperCase();
    if (!['GET', 'POST'].includes(normalizedMethod)) {
      res.status(405).json({ detail: 'Only GET and POST methods are allowed' });
      return;
    }

    const upstreamUrl = `${parsedUrl.origin}${pathname}${search}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 65000);

    try {
      const upstreamRes = await fetch(upstreamUrl, {
        method: normalizedMethod,
        signal: controller.signal,
        headers:
          normalizedMethod === 'POST'
            ? { 'Content-Type': 'application/json' }
            : undefined,
        body:
          normalizedMethod === 'POST' && body !== undefined
            ? JSON.stringify(body)
            : undefined,
      });

      const contentType = upstreamRes.headers.get('content-type') || 'application/json';
      const rawText = await upstreamRes.text();

      res.status(upstreamRes.status);
      res.setHeader('Content-Type', contentType);
      res.send(rawText);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        res.status(504).json({ detail: 'Upstream FastAPI request timed out' });
        return;
      }
      res.status(502).json({
        detail:
          err instanceof Error
            ? err.message
            : 'Unable to reach FastAPI backend from proxy',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AtmoGraph server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();

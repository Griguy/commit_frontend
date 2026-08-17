const express = require('express');
const client = require('prom-client');

const PORT = process.env.PORT || 8080;
const APP_VERSION = process.env.APP_VERSION || 'v1.0.0';
const BACKEND_URL = process.env.BACKEND_URL || 'http://backend:8080';
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS || 5000);

// Exposed on /metrics so Prometheus can scrape request rate, which KEDA /
// the Prometheus Adapter use to drive the frontend HPA (standard HPA can't
// scale on HTTP requests/sec natively).
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests received by the frontend',
  labelNames: ['method', 'path', 'status'],
  registers: [register],
});

const app = express();

app.use((req, res, next) => {
  res.on('finish', () => {
    httpRequestsTotal.inc({ method: req.method, path: req.path, status: res.statusCode });
  });
  next();
});

app.get('/healthz', (_req, res) => {
  res.status(200).send('ok');
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// Proxies to the backend instead of exposing it directly, so the backend
// Service can stay ClusterIP-only while the browser still gets live values.
app.get('/api/value', async (_req, res) => {
  try {
    const upstream = await fetch(`${BACKEND_URL}/api/value`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!upstream.ok) {
      throw new Error(`backend responded ${upstream.status}`);
    }
    const data = await upstream.json();
    res.json(data);
  } catch (err) {
    console.error('Backend fetch failed:', err.message);
    res.status(502).json({ error: 'backend_unavailable' });
  }
});

app.get('/', (_req, res) => {
  res.set('Content-Type', 'text/html').send(renderPage());
});

function renderPage() {
  const greeting = `Hello Lab-Commit ${APP_VERSION}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Lab-Commit</title>
<style>
  body { font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #0f172a; color: #f8fafc; }
  #msg { font-size: 1.5rem; }
</style>
</head>
<body>
  <div id="msg">${greeting}</div>
  <script>
    const greeting = ${JSON.stringify(greeting)};
    async function poll() {
      try {
        const res = await fetch('/api/value');
        if (res.ok) {
          const data = await res.json();
          document.getElementById('msg').textContent = greeting + ' - DB Value: ' + data.value;
        }
      } catch (e) {
        // keep showing the last known value on a transient failure
      }
    }
    poll();
    setInterval(poll, ${POLL_INTERVAL_MS});
  </script>
</body>
</html>`;
}

app.listen(PORT, () => console.log(`cm-frontend listening on :${PORT}`));

# cm-frontend

Lab-Commit frontend. Serves a page showing `Hello Lab-Commit <APP_VERSION>`
and polls its own `/api/value` endpoint every 5 seconds (browser-side) to
append the live database value, e.g. `Hello Lab-Commit v1.0.0 - DB Value: 5`.

`/api/value` is a thin server-side proxy to the backend's own `/api/value`,
so the backend Service never needs to be reachable from outside the
cluster — only the frontend is exposed via the internal ALB.

## Endpoints

- `GET /` — HTML page with the greeting and polling script.
- `GET /api/value` — proxies `BACKEND_URL/api/value` and returns its JSON.
- `GET /healthz` — liveness probe, always `200 ok`.
- `GET /metrics` — Prometheus exposition format, including
  `http_requests_total`, used by KEDA / Prometheus Adapter to scale the
  frontend on requests/sec.

## Configuration (environment variables)

| Variable           | Default                 | Notes                                |
|--------------------|--------------------------|---------------------------------------|
| `PORT`              | `8080`                  | HTTP listen port                      |
| `APP_VERSION`       | `v1.0.0`                | Displayed in the greeting             |
| `BACKEND_URL`       | `http://backend:8080`   | Backend Service DNS name inside EKS   |
| `POLL_INTERVAL_MS`  | `5000`                  | Browser-side poll interval            |

## Local development

```bash
npm install
BACKEND_URL=http://localhost:8081 npm start
```

## Build image

```bash
docker build -t cm-frontend:local .
```

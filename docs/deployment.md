# Deployment

**Flow:** `.joblib` model packages → FastAPI on Render (with the agent) → static site.

Live: site https://marketlens-6xix.onrender.com · API https://api-marketlens.onrender.com

## 1. Train and export

```powershell
python -m retorno5d.entrenar --todos --descargar
```

This writes three things:

| Output | Contents |
|---|---|
| `api/modelos/modelo_<asset>.joblib` | Model, features, error quantiles, metrics, latest forecast and the full error analysis |
| `api/requirements.txt` | Pinned versions for the API, including `openai` (the agent's LLM client) |
| `sitio_web/datos/marketlens.js` | Static snapshot of the analysis, forecast, last year of prices and context series. The site uses it for charts and as a fallback when the API is down |

The forecast is computed at training time. To keep it current, retrain after each close and push.

## 2. Run locally

```powershell
python -m uvicorn app:app --app-dir api --reload
```

```powershell
python -m http.server 5500 --directory sitio_web
```

Open http://localhost:5500. Locally, the site calls `http://127.0.0.1:8000`. To use another API,
add `?api=https://your-api.onrender.com` to the URL.

To try the agent locally, set the key and the prompt path in that terminal only. Never write the key
to a file:

```powershell
$env:GROQ_API_KEY = Read-Host "Groq key"; $env:INSTRUCCIONES_RUTA = "secretos\instrucciones.txt"
```

## 3. API

| Route | Returns |
|---|---|
| `GET /` | Status and loaded assets |
| `GET /activos` | Model, features, data dates and metrics per asset |
| `GET /pronostico/{activo}` | 90% range (`?nivel=0.65` also available), price range, central value, backtest and disclaimer |
| `GET /analisis/{activo}` | Error analysis: backtest series, rolling coverage, by volatility regime, by half-year, histogram, worst misses, weights |
| `POST /predecir/{activo}` | What-if scenario with custom feature values |
| `POST /agente` | Chat: `{"mensajes": [{"rol": "usuario", "contenido": "..."}], "idioma": "en"}`, with 1–12 messages of up to 500 characters |

The `backtest` block includes R² against both baselines, p-values against both, coverage per level,
and its verdict (`calibrado`, `demasiado ancho` or `demasiado angosto`).

## 4. Render (Blueprint)

`render.yaml` defines two services: the API (`api-marketlens`, free plan, Virginia, Python 3.12.10)
and the static site (`marketlens`).

1. In Render, choose **New → Blueprint** and select this repository.
2. Paste `GROQ_API_KEY` when Render asks for it. That is the only place the key goes.
3. Under **api-marketlens → Environment → Secret Files**, add `instrucciones.txt` with the full agent
   prompt. The API reads it from `/etc/secrets/instrucciones.txt`. Without it, the API falls back to
   a basic prompt that ships in `app.py`.
4. If Render assigns different URLs, update `ORIGENES` (CORS) and the `API` constant in
   `sitio_web/js/app.js` and `sitio_web/agente.html`.

Every push to `main` redeploys both services. On the free plan, the API sleeps after 15 idle minutes
and takes about a minute to wake up; the site warns the user and serves its snapshot meanwhile.

When you publish site changes, bump the `?v=` query on the CSS and JS links so browsers skip their
cached copies.

### Environment variables

| Variable | Purpose |
|---|---|
| `PYTHON_VERSION` | `3.12.10`, matching the training environment |
| `GROQ_API_KEY` | Groq key. Lives only on Render |
| `ORIGENES` | Allowed site origin for CORS, without a trailing slash |
| `DOCS_ACTIVAS` | `false` hides `/docs` in production |
| `AGENTE_ACTIVO` | `false` turns the agent off without a redeploy |
| `AGENTE_MODELO` | Default `openai/gpt-oss-120b` |
| `AGENTE_URL`, `AGENTE_API_KEY`, `AGENTE_TIMEOUT` | Switch LLM provider (see below). Timeout defaults to 30 s |
| `AGENTE_MAX_POR_MIN`, `AGENTE_MAX_POR_DIA`, `AGENTE_MAX_GLOBAL_DIA` | Agent rate limits (20 / 100 / 300) |
| `CONSULTA_MAX_POR_MIN`, `CONSULTA_MAX_POR_DIA`, `CONSULTA_MAX_GLOBAL_DIA` | Forecast rate limits (30 / 500 / 3000) |

Do **not** set `API_KEY`: the site is public and cannot hold a secret.

## 5. Switching the LLM provider

The agent uses the `openai` client against any OpenAI-compatible API that supports tool calling.

| Provider | `AGENTE_URL` | Key | `AGENTE_MODELO` (example) |
|---|---|---|---|
| Groq (default) | *(unset)* `https://api.groq.com/openai/v1` | `GROQ_API_KEY` or `AGENTE_API_KEY` | `openai/gpt-oss-120b` |
| OpenRouter | `https://openrouter.ai/api/v1` | `AGENTE_API_KEY` (required) | any model with tools |
| Ollama (local) | `http://localhost:11434/v1` | `AGENTE_API_KEY=local` | `gpt-oss:20b`, `qwen2.5:7b` |
| LM Studio (local) | `http://localhost:1234/v1` | `AGENTE_API_KEY=local` | the name LM Studio shows |

- `GROQ_API_KEY` is sent only to Groq. With any other URL you must set `AGENTE_API_KEY`, or the agent
  returns 503 instead of leaking the Groq key to a third party.
- The model must support tool calling, or the agent can't query MarketLens. Small (7–8B) models use
  tools poorly, so test them before you publish.
- A local model can't run on Render's free plan (512 MB RAM). It works for development, or in
  production on your own server.
- On CPU, a response can exceed 30 s, so raise `AGENTE_TIMEOUT`.
- When you change provider, update `privacidad.html`, `sitio_web/js/chat.js` and `agente.html`.

## 6. Security and privacy

- The LLM key and the full prompt never enter the repository.
- The API stores no conversations; the history lives in the browser. Messages go to the LLM
  provider, as `privacidad.html` explains.
- Per-IP and global in-memory rate limits apply, and `AGENTE_ACTIVO` is a kill switch.
- The agent answers only about Ecopetrol, Bancolombia and the methodology. It reads data through
  tools and gives no investment advice.
- If a key is ever exposed, revoke it at the provider and create a new one.

## 7. Diagrams

Built with Archify. Sources are in `docs/diagramas/fuentes/*.json` (Spanish) and `*-en.json`
(English). The exported SVGs are copied to `sitio_web/img/`.

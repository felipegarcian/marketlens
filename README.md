# MarketLens

**5-day return forecasts for the Ecopetrol (EC) and Bancolombia (CIB) ADRs, with a 90% range and a
public record of how often that range fails.**

[Live site](https://marketlens-6xix.onrender.com/?lang=en) ·
[Sitio en español](https://marketlens-6xix.onrender.com) ·
[API](https://api-marketlens.onrender.com) ·
[Methodology](docs/methodology.md) ·
[Deployment](docs/deployment.md)

Most market forecasts sell certainty. MarketLens publishes the error instead: every forecast comes
with a 90% range, a 668-day walk-forward backtest, and a breakdown of when the model fails. It is not
investment advice.

## Results

Out-of-sample walk-forward test, 2024-04-11 → 2026-12-08 (668 trading days, 34 retrains).

| | Ecopetrol (EC) | Bancolombia (CIB) |
|---|---|---|
| 90% range coverage | **86.8%** · calibrated | **88.0%** · calibrated |
| Average range width | 16.2 pp | 13.6 pp |
| Coverage in high volatility | 83.0% | 83.9% |
| MAE: model / forecast 0% / historical mean | 3.94% / 3.96% / 3.96% | 3.46% / 3.49% / 3.45% |
| Diebold–Mariano p-value vs. 0% / vs. mean | 0.57 / 0.64 | 0.10 / 0.54 |

**Reading it:**

- **The range works.** It promises 90% and delivers 87–88%, within the ±5 pp calibration tolerance.
- **The point forecast does not.** No model beats the naive baselines with significance, so the
  central value is shown only as a reference (`senal_validada: false` in the API).
- **It degrades under stress.** Coverage drops to ~83% in high-volatility regimes, and the worst
  60-day window hit only 63%.

## How it works

![MarketLens architecture](docs/diagramas/arquitectura-en.svg)

1. **Data:** daily prices from Yahoo Finance (EC, CIB, WTI, USD/COP, S&P 500) and Treasury rates
   from FRED (DGS10, T10Y2Y), since 2018, on the NYSE calendar.
2. **Features (5):** the asset's 5-day return and 20-day volatility, the 5-day WTI and USD/COP
   returns, and the 10y–2y yield-curve slope. All are known at the close of day *t*.
3. **Model:** standardized Ridge regression.
4. **Validation:** expanding walk-forward. The first fit uses 70% of the history, the model retrains
   every 20 days, and a 4-row purge separates train from test so that no future target leaks in.
5. **Range:** the 5th and 95th percentiles of out-of-sample errors.
6. **Serving:** a FastAPI service on Render loads one `.joblib` package per asset. The static site
   reads from the API and falls back to a bundled snapshot when the API is asleep.

More diagrams: [ML pipeline](docs/diagramas/pipeline-en.svg) ·
[walk-forward](docs/diagramas/walk-forward-en.svg) · [agent sequence](docs/diagramas/agente-en.svg).

### Guardrails, enforced by tests

| Risk | Guardrail |
|---|---|
| Mislabeled series (`yfinance` returns columns alphabetically) | Columns are mapped by ticker and checked against plausible price levels on every load |
| Look-ahead leakage | Training uses `[0, i − h + 1)`. A test fails if the model ever sees a target that was unknown at forecast time |
| Over- or under-wide ranges | Coverage gets a verdict with a ±5 pp tolerance: `calibrated`, `too wide` or `too narrow` |
| Fake skill | The `0%` and `historical mean` baselines always run. Signal counts only if it beats both (Diebold–Mariano p < 0.05) |

## AI agent

A chat assistant that answers questions about the forecast and the methodology. It calls two tools,
`consultar_proyeccion` and `consultar_desempeno`, that read the same model packages the site uses, so
it never invents numbers. It gives no investment advice and stores no conversations.

- **LLM:** any OpenAI-compatible API with tool calling. Groq (`openai/gpt-oss-120b`) is the
  default. OpenRouter, Ollama or LM Studio work through environment variables, with no code changes.
- **Secrets:** the API key and the full system prompt live only on Render (environment variable and
  Secret File). The repo ships a basic fallback prompt.
- **Limits:** per-IP and global rate limits, plus an `AGENTE_ACTIVO` kill switch.

## Quickstart

Requires Python 3.12. On Windows (PowerShell):

```powershell
python -m venv .venv
```

```powershell
.\.venv\Scripts\Activate.ps1
```

```powershell
pip install -r requirements.txt; pip install -e .
```

| Task | Command |
|---|---|
| Run the tests (44) | `python -m pytest` |
| Run an experiment | `python -m retorno5d.experimentos --activo bancolombia` (`--help` for options) |
| Retrain and export | `python -m retorno5d.entrenar --todos --descargar` |
| Start the API | `python -m uvicorn app:app --app-dir api --reload` → http://127.0.0.1:8000/docs |
| Serve the site | `python -m http.server 5500 --directory sitio_web` → http://localhost:5500 |

scikit-learn is pinned to 1.6.1 because the published models were trained with it.

## Repository layout

Code identifiers are in Spanish (the course language). The site is bilingual (ES/EN).

```
src/retorno5d/      ML pipeline (installable package)
  datos.py            download (Yahoo, FRED), CSV backup, cleaning, column checks
  features.py         target and features
  validacion.py       purged walk-forward splits and empirical intervals
  modelos.py          baselines (cero, media) and candidate models
  metricas.py         MAE, RMSE, R² vs. baselines, Diebold–Mariano, coverage verdict
  analisis.py         error analysis: by volatility regime, half-year, worst misses, weights
  experimentos.py     CLI that compares models and appends to the experiment log
  entrenar.py         final fit → api/modelos/*.joblib + site snapshot
api/                FastAPI service: /pronostico, /analisis, /predecir, /agente
sitio_web/          static bilingual site (landing, agent page, privacy)
notebooks/          end-to-end walkthrough of the pipeline
reportes/           experiment log (resultados.csv)
docs/               methodology, deployment and Archify diagrams
tests/              data, leakage, validation and API tests
```

## Team

- **Luis Felipe García** · [LinkedIn](https://www.linkedin.com/in/luis-felipe-garcia-naranjo/) · [GitHub](https://github.com/felipegarcian)
- **María del Carmen Torres Jaramillo** · [LinkedIn](https://www.linkedin.com/in/mar%C3%ADa-del-carmen-torres-jaramillo-1b2124302/)
- **Valeria Vélez Henao** · [LinkedIn](https://www.linkedin.com/in/valeria-v%C3%A9lez-henao-68293929b) · [GitHub](https://github.com/Valeriahenao9211)

Final project for the Artificial Intelligence course at Estud-IA (group C2-IA-LM18-G4).

> **Disclaimer:** MarketLens is an academic project. It is not investment advice and promises no
> returns. It measures how reliable a forecast is.

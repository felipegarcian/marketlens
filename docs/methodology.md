# Methodology

## Question

> Do international macro-financial variables forecast the 5-day return of the Ecopetrol (EC) and
> Bancolombia (CIB) ADRs **better than a naive baseline**, with statistical significance and
> stability over time?

If they don't, the project is still useful as a **range forecast**: a calibrated 90% interval tells
an investor how much a 5-day move can deviate, even when the direction is unpredictable.

## Data

| Source | Series | Column | Use |
|---|---|---|---|
| Yahoo Finance | `EC` | `Ecopetrol_EC` | target and features |
| Yahoo Finance | `CIB` | `Bancolombia_CIB` | target and features |
| Yahoo Finance | `CL=F` | `WTI_Crude` | 5-day return |
| Yahoo Finance | `COP=X` | `USD_COP` | 5-day return |
| Yahoo Finance | `^GSPC` | `SP500_Close` | context; extended feature set |
| FRED | `T10Y2Y` | `T10Y2Y` | yield-curve slope |
| FRED | `DGS10` | `DGS10` | 5-day change; extended feature set |

Daily data from 2018-01-31 with dividend-adjusted prices (`auto_adjust=True`), 2,226 rows as of
2026-12-15.

**Data handling** (`datos.py`, `features.py`):

- Columns are renamed **by ticker**, never by position, and each price column is checked against a
  plausible level when it loads.
- Rows follow the trading calendar of the ADR, not the union of all calendars. This avoids fake
  zero-return days created by forward filling.
- FRED series are lagged one day, because they are published the day after.
- Negative WTI (2020-04-20) is treated as missing, and spurious USD/COP jumps are cleaned.

## Target and features

`target_t = price_{t+5} / price_t − 1` on the ADR's trading calendar. Every feature uses only
information known at the close of *t*.

| Set | Features |
|---|---|
| `notebook` (published) | `ret_activo_5d`, `vol_activo_20d`, `ret_wti_5d`, `ret_usdcop_5d`, `curva_10y_2y` |
| `ampliado` | `notebook` + `ret_activo_20d`, `ret_sp500_5d`, `var_dgs10_5d` |

## Validation

Expanding walk-forward:

- The first fit uses the initial 70% of the history.
- The model retrains every 20 trading days.
- Between train and test, `h − 1 = 4` rows are purged. Their 5-day target was still unknown at
  forecast time, so training uses `[0, i − h + 1)`.
- Test period: 2024-04-11 → 2026-12-08, 668 days and 34 retrains.

**Models compared:** the baselines `cero` (always forecast 0%) and `media` (the historical mean known
at forecast time), plus Ridge and Random Forest variants. The published model is a standardized
Ridge.

**Interval:** the empirical 5th and 95th percentiles of out-of-sample residuals give the 90% range.
A normal-approximation alternative is available (`--intervalo normal`).

## Decision criteria

| Criterion | Threshold | Why |
|---|---|---|
| Out-of-sample R² vs. 0% and vs. historical mean (`r2_oos`, `r2_vs_media`) | > 0 | Reduces error against both baselines |
| Diebold–Mariano vs. `cero` and `media` (`dm_p`, `dm_p_media`) | < 0.05 | The improvement is not luck |
| Stability | holds in at least 2 of 3 test sub-periods | Not driven by one episode |
| Interval coverage (`calibracion_XX`) | level ± 5 pp; over-coverage also fails | The range communicates risk honestly |
| Directional accuracy | > share of up days in the period | Useful for direction |

- **Go (return forecast):** the first three criteria hold.
- **Partial go (range forecast):** only coverage holds. The range is published and the central value
  is shown as a reference, with a warning. The API sets `senal_validada = true` only when the first
  two criteria hold.

The classic `r2` compares against the mean of the **test** period, which uses future data and is not
a possible forecast, so it is never used for decisions.

## Results

Status: **partial go**. The range is published; the point forecast is not validated.

### Published models (Ridge, `notebook` features, 90% empirical range)

| | Ecopetrol | Bancolombia |
|---|---|---|
| Coverage / verdict | 86.8% · calibrated | 88.0% · calibrated |
| Average width | 16.2 pp | 13.6 pp |
| MAE model / 0% / mean | 3.94% / 3.96% / 3.96% | 3.46% / 3.49% / 3.45% |
| R² vs. 0% / vs. mean | −0.003 / −0.006 | +0.024 / −0.001 |
| DM p-value vs. 0% / vs. mean | 0.57 / 0.64 | 0.10 / 0.54 |
| Directional accuracy (up days) | 50.1% (50.4%) | 57.2% (58.1%) |
| Misses above / below range | 38 / 50 | 40 / 40 |

### Coverage by volatility regime

| Regime | Ecopetrol | Bancolombia |
|---|---|---|
| Low | 87.9% | 90.6% |
| Medium | 89.6% | 89.6% |
| High | 83.0% | 83.9% |

The worst rolling 60-day window covered 63%. Coverage by half-year ranged from 78% to 98%.

### Experiment log

Every run of `python -m retorno5d.experimentos` appends to
[`reportes/experimentos/resultados.csv`](../reportes/experimentos/resultados.csv), which is the
source of truth.

| ID | Flags | Best candidate | r2_oos | p vs. 0% | p vs. mean | Coverage 65 / 90 | Conclusion |
|---|---|---|---|---|---|---|---|
| E-01 | *(default: ecopetrol, h=5, empirical)* | rf_notebook | +0.006 | 0.30 | 0.28 | 58.5 / 86.1 | No significant signal |
| E-02 | `--intervalo normal` | rf_notebook | +0.006 | 0.30 | 0.28 | 71.6 / 92.2 | Normal intervals are too wide at 65% |
| E-03 | `--features ampliado` | ridge_notebook | −0.006 | 0.60 | 0.64 | 61.5 / 86.5 | More features add noise |
| E-04 | `--activo bancolombia` | ridge_notebook | +0.027 | 0.055 | 0.40 | 62.7 / 87.9 | The "gain" is drift: `media` alone reaches p = 0.017 vs. 0% |
| E-05 | `--activo bancolombia --features ampliado` | ridge_notebook | +0.013 | 0.26 | 0.72 | 60.5 / 87.7 | No signal |
| E-06 | `--horizonte 1` | rf_notebook | +0.012 | 0.17 | 0.17 | 59.0 / 87.3 | No signal |
| E-07 | `--horizonte 20` | random_forest | +0.035 | 0.28 | 0.32 | 57.2 / 80.7 | No signal; intervals too narrow |
| E-15 | *(default, data to 2026-12-16)* | rf_notebook | +0.005 | 0.33 | 0.32 | 59.0 / 86.8 | No significant signal |
| E-16 | `--activo bancolombia` | ridge_notebook | +0.028 | **0.047** | 0.37 | 62.3 / 88.0 | Beats 0%, not the mean (`r2_vs_media` +0.003): trend, not signal |

**Takeaways**

1. No model beats both baselines with significance, at 1, 5 or 20 days, for either stock.
2. The MAE is essentially the naive baseline's MAE: about 3.95% for Ecopetrol and 3.5% for
   Bancolombia.
3. Bancolombia's apparent edge over 0% comes from its uptrend in the test period (about 20 → 79 USD).
   That is drift, not macro signal, and it need not repeat.
4. Empirical 90% ranges are calibrated (86–88%). At 65% they run narrow (58–63%) because recent
   volatility exceeds the historical level.

## Risks and assumptions

- 5-day returns have a very low signal-to-noise ratio, so R² near zero is expected.
- Regime changes (2020, 2022, Colombian elections) can break past relationships.
- Overlapping 5-day targets make the effective sample about five times smaller than the row count.
- Yahoo Finance is free and unguaranteed. Its `COP=X` series closes about one day out of sync with
  NYSE.

## Next experiments

| ID | Idea | Hypothesis |
|---|---|---|
| E-08 | Align USD/COP to the NYSE close (official TRM or a source with a known close time) | The hidden −0.34 correlation could add signal |
| E-09 | Quantile regression intervals | Ranges that widen with volatility |
| E-10 | Volatility-scaled residuals before taking quantiles | Better 65% calibration in turbulent periods |
| E-11 | Technical indicators (RSI, Bollinger, MACD) | Unlikely to help; worth ruling out |
| E-12 | Rolling window (`--ventana 500`) | Adapts to regime changes |
| E-13 | Stability across 3 test sub-periods | Required by the go/no-go criteria |
| E-14 | **Pivot: forecast volatility instead of return** | Volatility is predictable; this may be the real opportunity |

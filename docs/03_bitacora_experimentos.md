# Bitácora de experimentos

Cada corrida de `python -m retorno5d.experimentos` agrega sus métricas a
[`reportes/experimentos/resultados.csv`](../reportes/experimentos/resultados.csv) y guarda en una
carpeta propia las predicciones de cada modelo y el gráfico `backtest.png`. Esta página resume
las conclusiones; el CSV es la fuente de verdad.

**Datos (E-01 a E-07):** 2018-01-31 a 2026-12-04 · **Prueba fuera de muestra:** 2024-04-09 en
adelante (668 días) · Walk-Forward expansivo, reentreno cada 20 días, purga de `h − 1` filas.

Desde el 2026-12-20 la bitácora CSV también trae `r2_vs_media` (R² frente a la media histórica) y
`calibracion_65` / `calibracion_90` (veredicto de la cobertura con tolerancia de ±5 puntos). Las
corridas anteriores quedan con esas columnas vacías.

## Resultados

| ID | Comando (`python -m retorno5d.experimentos …`) | Mejor candidato | r2_oos | p vs. cero | p vs. media | Cobertura 65 / 90 | Conclusión |
|---|---|---|---|---|---|---|---|
| E-01 | *(por defecto: ecopetrol, notebook, h=5, empírico)* | rf_notebook | +0,006 | 0,30 | 0,28 | 58,5 / 86,1 | Sin señal significativa |
| E-02 | `--intervalo normal` | rf_notebook | +0,006 | 0,30 | 0,28 | 71,6 / 92,2 | El método del notebook ensancha de más al 65 % |
| E-03 | `--features ampliado` | ridge_notebook | −0,006 | 0,60 | 0,64 | 61,5 / 86,5 | Más variables empeoran (más ruido) |
| E-04 | `--activo bancolombia` | ridge_notebook | +0,027 | 0,055 | 0,40 | 62,7 / 87,9 | La "mejora" es la tendencia: la `media` sola logra p=0,017 vs. cero |
| E-05 | `--activo bancolombia --features ampliado` | ridge_notebook | +0,013 | 0,26 | 0,72 | 60,5 / 87,7 | Sin señal |
| E-06 | `--horizonte 1` | rf_notebook | +0,012 | 0,17 | 0,17 | 59,0 / 87,3 | Sin señal |
| E-07 | `--horizonte 20` | random_forest | +0,035 | 0,28 | 0,32 | 57,2 / 80,7 | Sin señal; intervalos angostos |

### Corridas con datos al 2026-12-16 (prueba desde 2024-04-11, 668 días)

| ID | Comando | Mejor candidato | r2_oos | r2_vs_media | p vs. cero | p vs. media | Cobertura 65 / 90 | Conclusión |
|---|---|---|---|---|---|---|---|---|
| E-15 | *(por defecto: ecopetrol)* | rf_notebook | +0,005 | +0,003 | 0,33 | 0,32 | 59,0 (angosto) / 86,8 (calibrado) | Sin señal significativa |
| E-16 | `--activo bancolombia` | ridge_notebook | +0,028 | +0,003 | **0,047** | 0,37 | 62,3 / 88,0 (ambos calibrados) | Le gana a "cero" con significancia, pero no a la `media`: es la tendencia, no señal |

## Lectura

1. **No hay evidencia de poder predictivo sobre el retorno** con estas variables: ningún modelo le
   gana con significancia (p < 0,05) a "pronosticar 0" y a "pronosticar la media" a la vez.
2. Los MAE (~3,95 % Ecopetrol, ~3,5 % Bancolombia) son prácticamente los de la referencia ingenua;
   el MAE "bueno" del notebook (3,90 %) también lo era.
3. En Bancolombia la media histórica gana por la fuerte tendencia alcista del periodo de prueba
   (de ~20 a ~79 USD). Eso es *drift*, no señal macro, y no tiene por qué repetirse. E-16 lo muestra
   con `r2_vs_media`: el mejor modelo apenas mejora a la media (+0,003) y sin significancia.
4. Los **intervalos empíricos al 90 %** quedan cerca de lo prometido (86-88 %); al 65 % quedan algo
   angostos (58-63 %), señal de que la volatilidad reciente supera a la histórica.

## Próximos experimentos

| ID | Idea | Cómo | Hipótesis |
|---|---|---|---|
| E-08 | Alinear el USD/COP (desfase de un día de `COP=X`) | TRM del Banco de la República o fuente con hora de cierre conocida; nueva columna en `config.TICKERS_YAHOO`/`datos.py` | La correlación −0,34 oculta puede aportar señal |
| E-09 | Intervalos por regresión cuantílica (opción A del notebook) | Agregar `GradientBoostingRegressor(loss="quantile")` o `QuantileRegressor` en `modelos.py` | Intervalos que se ensanchan con la volatilidad |
| E-10 | Intervalo escalado por volatilidad | Residuos normalizados por `vol_activo_20d` antes de tomar cuantiles | Mejor calibración del 65 % en periodos agitados |
| E-11 | Indicadores técnicos (opción B) | Nuevo conjunto en `config.CONJUNTOS_FEATURES` (RSI, Bollinger, MACD) | Poco probable que ayude; vale la pena descartarlo |
| E-12 | Ventana móvil | `--ventana 500` | Adaptarse a cambios de régimen |
| E-13 | Estabilidad por sub-periodos | Partir la prueba en 3 tramos y repetir métricas | Requisito del criterio go/no-go |
| E-14 | **Pivote: pronosticar volatilidad / rango** | Objetivo = `|retorno 5d|` o volatilidad realizada 5d | La volatilidad sí es predecible; podría ser la oportunidad real del proyecto |

Registre aquí cada experimento nuevo con su ID, comando y conclusión.

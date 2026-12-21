# Ficha del proyecto — MarketLens

**Equipo:** Luis Felipe García · María del Carmen Torres Jaramillo · Valeria Henao. **Publicación:** intervalo del 90 % (mejor calibrado que el de 65 %), landing con proyección en un clic, análisis del error y agente con un proveedor LLM compatible con OpenAI, hoy Groq (ver [04_publicacion.md](04_publicacion.md)).

## Problema

Estimar el **retorno a 5 días hábiles** de los ADR de **Ecopetrol (EC)** y **Bancolombia (CIB)**,
junto con un **intervalo de confianza** (65 % y 90 %), usando variables macro-financieras
internacionales: petróleo WTI, dólar (USD/COP), S&P 500 y tasas del Tesoro de EE. UU.

## Pregunta de oportunidad

> ¿Las variables macro aportan información para pronosticar el retorno a 5 días **mejor que una
> referencia ingenua**, de forma estadísticamente significativa y estable en el tiempo?

Si la respuesta es no, el proyecto sigue siendo valioso como **pronóstico de rango/riesgo** (el
intervalo), pero no como pronóstico de dirección.

## Datos

| Fuente | Serie | Columna | Uso |
|---|---|---|---|
| Yahoo Finance | `EC` | `Ecopetrol_EC` | Objetivo / features |
| Yahoo Finance | `CIB` | `Bancolombia_CIB` | Objetivo / features |
| Yahoo Finance | `CL=F` | `WTI_Crude` | Feature (retorno 5d) |
| Yahoo Finance | `COP=X` | `USD_COP` | Feature (retorno 5d) — ver desfase en la revisión §9 |
| Yahoo Finance | `^GSPC` | `SP500_Close` | Feature (conjunto ampliado) |
| FRED | `T10Y2Y` | `T10Y2Y` | Feature (pendiente de la curva) |
| FRED | `DGS10` | `DGS10` | Feature (cambio 5d, conjunto ampliado) |

Periodo: 2018-01-01 a hoy. Precios ajustados por dividendos (`auto_adjust=True`).

## Variable objetivo

`objetivo_t = precio_{t+5} / precio_t − 1` sobre el calendario de negociación del ADR.

## Variables predictoras

| Conjunto | Variables |
|---|---|
| `notebook` | `ret_activo_5d`, `vol_activo_20d`, `ret_wti_5d`, `ret_usdcop_5d`, `curva_10y_2y` |
| `ampliado` | `notebook` + `ret_activo_20d`, `ret_sp500_5d`, `var_dgs10_5d` |

Todas usan solo información conocida al cierre de `t`.

## Validación

Walk-Forward expansivo: primer entrenamiento con el 70 % inicial, reentreno cada 20 días, purga de
`h − 1` filas entre entrenamiento y prueba. Prueba fuera de muestra: abril 2024 → hoy (~668 días).

## Criterios de decisión (go / no-go)

| Criterio | Umbral | Para qué |
|---|---|---|
| R² fuera de muestra vs. pronosticar 0 y vs. la media histórica (`r2_oos`, `r2_vs_media`) | > 0 | El modelo reduce el error frente a ambas referencias |
| Diebold-Mariano vs. `cero` y vs. `media` (`dm_p`, `dm_p_media`) | < 0,05 | La mejora no es suerte |
| Estabilidad | Se mantiene en al menos 2 de 3 sub-periodos de prueba | No depende de un solo episodio |
| Cobertura del intervalo (`calibracion_XX`) | nivel ± 5 puntos; pasarse también falla ("demasiado ancho") | El rango comunica bien el riesgo |
| Acierto de dirección | > % de días al alza del periodo (lo que logra `media`) | Útil para decidir sentido |

**Go (pronóstico de retorno):** cumple los tres primeros.
**Go parcial (pronóstico de rango):** solo cumple la cobertura; se publica el intervalo y el valor
central se presenta como referencia, con advertencia (así lo hace hoy la API: `senal_validada`, que
exige los dos primeros criterios: `r2_oos > 0`, `r2_vs_media > 0`, `dm_p < 0,05` y `dm_p_media < 0,05`).

El `r2` clásico se mide contra la media del periodo de **prueba**, que usa datos futuros y no es un
pronóstico posible; por eso no se usa para decidir. La comparación válida es `r2_vs_media`.
**No-go:** no cumple ninguno; replantear el objetivo (ver bitácora, línea "volatilidad").

## Estado (2026-12-20)

Fase de validación. Con los datos corregidos, **ningún modelo supera con significancia a las
referencias ingenuas** en Ecopetrol ni en Bancolombia, en horizontes de 1, 5 y 20 días
(detalle en [03_bitacora_experimentos.md](03_bitacora_experimentos.md)). En Bancolombia algunos
modelos le ganan a "pronosticar 0" (p = 0,047 en E-16), pero no a la media histórica (p = 0,37):
es la tendencia del periodo, no señal. Los intervalos empíricos al 90 % están calibrados (86,8 % y
88,0 % en los modelos publicados); al 65 % quedan algo angostos en Ecopetrol (59 %).

## Riesgos y supuestos

* Baja relación señal/ruido de los retornos a 5 días: R² cercano a 0 es lo esperable.
* Cambios de régimen (2020, 2022, elecciones en Colombia) pueden invalidar relaciones pasadas.
* Los retornos a 5 días se solapan: la muestra efectiva es ~5 veces menor que el número de filas.
* Dependencia de Yahoo Finance (gratuito, sin garantía, desfase de `COP=X`).
* Uso académico: el sitio y la API advierten que no es recomendación de inversión.

# MarketLens — Proyecciones a 5 días que muestran cuánto pueden fallar

**Equipo:** Luis Felipe García · María del Carmen Torres Jaramillo · Valeria Henao

Los inversionistas pequeños deciden con intuición o con "predicciones" que no dicen cuánta
incertidumbre tienen ni qué tan bien han funcionado antes. MarketLens estima el **retorno a 5 días
hábiles** de los ADR de **Ecopetrol (EC)** y **Bancolombia (CIB)** con un **rango del 90 %**, lo evalúa
con un **backtest walk-forward** y publica el historial de aciertos y errores. No es una
recomendación de inversión ni promete ganancias: mide qué tan confiable es el pronóstico.

Preguntas que responde:

1. ¿Se puede pronosticar el retorno a corto plazo mejor que un modelo ingenuo? **Todavía no**: el
   error del modelo no es significativamente menor que pronosticar 0 % o el promedio histórico
   (p ≥ 0,09). En Bancolombia le gana a "pronosticar 0", pero no al promedio histórico: esa ventaja
   es la tendencia alcista del periodo, no señal.
2. ¿Qué tan anchos son los márgenes de error? **Unos ±7–8 %** a 5 días; el rango del 90 % acierta
   87–88 % de las veces, dentro de la tolerancia de ±5 puntos (calibrado).
3. ¿Cuándo deja de servir? **Con volatilidad alta** la cobertura cae a 83–84 %, y hubo ventanas de
   60 días con solo 63 % de aciertos.

El sitio muestra la proyección con un clic, explica cómo se calcula y entrena, presenta el análisis
del error y trae un **agente** que responde preguntas consultando el modelo. El agente usa un modelo de
lenguaje con API compatible con OpenAI: hoy Groq, y se puede cambiar a OpenRouter o a un modelo local
(Ollama, LM Studio) con variables de entorno, sin tocar código.

> **Estado (2026-12-20): fase de validación.** Ver [bitácora](docs/03_bitacora_experimentos.md) y
> [criterios go/no-go](docs/01_ficha_proyecto.md#criterios-de-decisión-go--no-go).

## Cómo funciona

![Arquitectura de MarketLens](docs/diagramas/arquitectura.svg)

Los datos públicos entran al pipeline `retorno5d`, que valida el modelo con walk-forward y genera un
paquete `.joblib` por activo. La API FastAPI en Render carga esos paquetes, sirve la proyección y
conecta el agente con el proveedor de modelos de lenguaje (Groq por defecto). El sitio consulta la API y, si no responde, usa una copia estática.
Más diagramas: [pipeline de ML](docs/diagramas/pipeline.svg) y [secuencia del agente](docs/diagramas/agente.svg).
Las versiones interactivas están en `docs/diagramas/*.html`.

## Documentos

| Documento | Contenido |
|---|---|
| [docs/01_ficha_proyecto.md](docs/01_ficha_proyecto.md) | Problema, datos, variables, validación, criterios de decisión, riesgos |
| [docs/02_revision_notebook.md](docs/02_revision_notebook.md) | Hallazgos del notebook original (incluye un error crítico de columnas) y su corrección |
| [docs/03_bitacora_experimentos.md](docs/03_bitacora_experimentos.md) | Resultados de cada experimento y próximos pasos |
| [docs/04_publicacion.md](docs/04_publicacion.md) | Cómo entrenar y publicar la API, el sitio y el agente (Render, proveedor LLM, Secret File) |
| [docs/05_sustentacion.md](docs/05_sustentacion.md) | Guía de la sustentación final: recorrido de 10 minutos, lecciones, próximos pasos y preguntas |

## Estructura

```
├── src/retorno5d/            Paquete con el pipeline (importable desde notebooks)
│   ├── config.py             Rutas, tickers, activos, conjuntos de variables
│   ├── datos.py              1. Descarga (Yahoo + FRED), respaldo CSV, limpieza y control de columnas cruzadas
│   ├── features.py           2. Variable objetivo y variables predictoras
│   ├── validacion.py         3. Walk-Forward sin fuga + intervalos (normal / empírico)
│   ├── modelos.py            Catálogo: referencias (cero, media), réplicas del notebook, ajustados
│   ├── metricas.py           4. MAE, RMSE, R² vs. cero y vs. media, Diebold-Mariano, cobertura y su veredicto
│   ├── experimentos.py       CLI: compara modelos y escribe la bitácora
│   ├── analisis.py           Análisis del error (régimen, periodo, histograma, fallos, pesos)
│   └── entrenar.py           5. Modelo final -> api/modelos/*.joblib + datos del sitio
├── notebooks/
│   ├── 01_exploracion_datos_retorno_5d_ORIGINAL.ipynb   Notebook original (sin cambios)
│   └── 02_pipeline_walk_forward.ipynb                    Pipeline completo usando el paquete
├── api/                      FastAPI (lo que se publica en Render)
│   ├── app.py                Pronóstico, análisis y agente (/agente)
│   ├── modelos/              Paquetes .joblib (generados por entrenar)
│   └── requirements.txt      Versiones fijadas (generado por entrenar)
├── sitio_web/                Landing (index.html), agente.html, privacidad.html
│   ├── js/                   app.js (ficha, proyección y secciones), graficas.js (SVG), chat.js (chat flotante)
│   ├── img/                  Diagramas del sistema
│   └── datos/marketlens.js   Análisis y precios exportados por entrenar
├── docs/diagramas/           Diagramas (SVG, HTML interactivo y fuentes .json de Archify)
├── secretos/                 Instrucciones completas del agente (NO se versiona; Secret File en Render)
├── reportes/experimentos/    resultados.csv (bitácora) + una carpeta por corrida
├── data/raw/                 Respaldo del dataset descargado (no se versiona)
└── tests/                    Pruebas: columnas, fuga de información, validación, API
```

## Puesta en marcha (Windows / PowerShell)

```powershell
python -m venv .venv
```

```powershell
.\.venv\Scripts\Activate.ps1
```

```powershell
pip install -r requirements.txt
```

```powershell
pip install -e .
```

> **scikit-learn 1.6.1 a propósito.** En este equipo, el Control de aplicaciones de Windows bloquea
> una DLL de scikit-learn 1.10 (`_dist_metrics`). La 1.6.1 carga bien y es la misma versión del
> proyecto de ejemplo.

## Flujo de trabajo

| Paso | Comando |
|---|---|
| Descargar / refrescar datos | `python -m retorno5d.experimentos --descargar` (o `datos.descargar()` en el notebook) |
| Correr un experimento | `python -m retorno5d.experimentos --activo bancolombia --features ampliado` |
| Ver opciones | `python -m retorno5d.experimentos --help` |
| Entrenar y empaquetar para la API | `python -m retorno5d.entrenar --todos` |
| Probar todo | `python -m pytest` |
| Levantar la API | `python -m uvicorn app:app --app-dir api --reload` → http://127.0.0.1:8000/docs |
| Ver el sitio | `python -m http.server 5500 --directory sitio_web` → http://localhost:5500 |

## Por qué el 90 % y no el 65 %

El rango del 90 % no es más *preciso* (es más ancho), sino mejor **calibrado**: promete 90 % y en el
backtest acertó 87–88 %. Para una decisión con dinero interesa más un rango que casi siempre contiene
el resultado que uno estrecho que falla una de cada tres veces.

Un rango se considera **calibrado** si su cobertura queda a ±5 puntos del nivel prometido. Cubrir de
más no es un acierto: significa un rango más ancho de lo necesario. El veredicto (`calibrado`,
`demasiado ancho` o `demasiado angosto`) se calcula en `metricas.veredicto_cobertura` y llega a la
bitácora, a la API, al agente y al texto del sitio.

## Hallazgos principales del notebook original

| # | Hallazgo | Cómo lo resuelve y lo vigila el proyecto |
|---|---|---|
| 1 | **Columnas cruzadas (crítico):** `yfinance` ordena las columnas alfabéticamente y el notebook las renombró por posición. "WTI" era Bancolombia, "USD/COP" era el WTI y "Bancolombia" era el dólar. Las conclusiones de correlación y las variables del modelo estaban mezcladas. | Se renombra por ticker (`datos.renombrar_yahoo`). Al cargar o descargar, `datos.validar_columnas` revisa que el valor típico de cada precio sea plausible: un CSV viejo con las columnas cruzadas (el notebook original guarda el mismo archivo) falla con un error claro. |
| 2 | **Fuga de información** en el Walk-Forward: faltaba purgar las 4 filas cuyo objetivo aún no se conocía. | Se entrena con `[0, i − h + 1)` (`validacion.particiones`). Una prueba revisa las filas que el modelo recibe realmente al entrenar y falla si se vuelve a entrenar con `[0, i)`. |
| 3 | **Cobertura mal interpretada:** 76 % para un intervalo del 65 % es un intervalo demasiado ancho, no un "cumple". | Veredicto con tolerancia de ±5 puntos (`calibracion_XX` en las métricas), publicado en la API y usado por el sitio en vez de una frase fija. |
| 4 | **Sin referencias ingenuas:** el R² negativo ya indicaba que no se le ganaba a la media. | Los modelos `cero` y `media` corren siempre. Se reporta `r2_vs_media` (contra la media histórica, la que se conocía al pronosticar) y Diebold-Mariano contra ambos. La señal solo se valida si le gana a las dos con significancia. |

Detalle y otros cinco hallazgos en [docs/02_revision_notebook.md](docs/02_revision_notebook.md).

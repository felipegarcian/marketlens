# Publicación de MarketLens: modelo, API, sitio y agente

Esquema: **modelo `.joblib` → API FastAPI en Render (con agente) → sitio web estático**.
Lo que se publica es el intervalo del **90 %**. En el backtest acertó 86,8 % (Ecopetrol) y 88,0 %
(Bancolombia), cerca de lo prometido. El valor central se muestra solo como referencia porque el
modelo todavía no supera a los modelos ingenuos.

## 1. Entrenar y generar los datos del sitio

```powershell
.\.venv\Scripts\Activate.ps1
```

```powershell
python -m retorno5d.entrenar --todos --descargar
```

Esto escribe:

| Archivo | Para qué |
|---|---|
| `api/modelos/modelo_ecopetrol.joblib`, `modelo_bancolombia.joblib` | Modelo, variables, cuantiles del error, métricas, pronóstico del último cierre y el **análisis del error** completo |
| `api/requirements.txt` | Versiones exactas (incluye `openai`, el cliente con que el agente habla con el proveedor LLM) |
| `sitio_web/datos/marketlens.js` | Copia estática del análisis, del pronóstico, de los precios del último año y de las variables de contexto (WTI, USD/COP, S&P 500, curva de tasas). El landing la usa para las gráficas y como respaldo si la API no responde. Es `.js` (no `.json`) para que el sitio funcione también abriendo el archivo directamente |

> El pronóstico se calcula al entrenar. Para tenerlo al día, reentrene después de cada cierre y
> vuelva a publicar `api/` y `sitio_web/`.

## 2. Probar en local

API (terminal 1):

```powershell
.\.venv\Scripts\python -m uvicorn app:app --app-dir api --reload
```

Sitio (terminal 2):

```powershell
.\.venv\Scripts\python -m http.server 5500 --directory sitio_web
```

Abra http://localhost:5500. En local el sitio llama a `http://127.0.0.1:8000`; para apuntar a otra
API agregue `?api=https://su-api.onrender.com`.

Para probar el agente en local, defina la clave y las instrucciones **en esa terminal** antes de
levantar la API (no la escriba en ningún archivo del proyecto):

```powershell
$env:GROQ_API_KEY = Read-Host "Clave de Groq"; $env:INSTRUCCIONES_RUTA = "secretos\instrucciones.txt"
```

### Endpoints

| Método y ruta | Qué devuelve |
|---|---|
| `GET /` | Estado y activos cargados |
| `GET /activos` | Modelo, variables, fecha de datos y métricas de cada activo |
| `GET /pronostico/{activo}` | Rango del 90 % (por defecto; `?nivel=0.65` también existe), rango en precio, valor central, backtest y aviso |
| `GET /analisis/{activo}` | Análisis del error: serie del backtest, cobertura móvil, por volatilidad, por semestre, histograma, peores fallos, pesos |
| `POST /predecir/{activo}` | Escenario "qué pasaría si" con variables propias |

El bloque `backtest` de `/pronostico` y `/activos` incluye `r2_vs_pronosticar_cero`,
`r2_vs_media_historica`, los p-valores frente a ambas referencias, la `cobertura` por nivel y su
`calibracion` (`calibrado`, `demasiado ancho` o `demasiado angosto`, con tolerancia de ±5 puntos).
El `resumen` de `/analisis` trae lo mismo para el nivel publicado (`r2_vs_media`, `calibracion`,
`tolerancia_cobertura`). Los paquetes entrenados antes del 2026-12-20 no traen estos campos:
reentrene con `python -m retorno5d.entrenar --todos`.
| `POST /agente` | Chat. Recibe `{"mensajes": [{"rol": "usuario", "contenido": "..."}]}` (1–12 mensajes de hasta 500 caracteres) |

## 3. Publicar en Render con el Blueprint (recomendado)

El archivo `render.yaml` describe los dos servicios: la API (`api-marketlens`, plan gratis, región
Virginia, Python 3.12.10) y el sitio estático (`marketlens`).

1. Suba el repositorio a GitHub.
2. Render → **New → Blueprint** → conecte GitHub y elija el repositorio. Render lee `render.yaml`.
3. Render pide el valor de `GROQ_API_KEY`: péguelo allí (solo allí). Confirme con **Apply**.
4. Cuando la API exista: **api-marketlens → Environment → Secret Files → Add**, con nombre
   `instrucciones.txt` y el contenido de `secretos/instrucciones.txt`. Guarde; Render redespliega.
5. Revise las direcciones que asignó Render. Si no son `https://api-marketlens.onrender.com` y
   `https://marketlens.onrender.com` (porque el nombre ya estaba tomado), cambie `ORIGENES` en la API
   y la constante `API` en `sitio_web/js/app.js` y `sitio_web/agente.html`, y suba el cambio.

Desde entonces, cada `git push` a `main` vuelve a desplegar automáticamente.

**Direcciones publicadas:** sitio `https://marketlens-6xix.onrender.com` (Render agregó el sufijo
porque `marketlens` estaba tomado) y API `https://api-marketlens.onrender.com`.

**Plan gratis:** la API se duerme tras 15 minutos sin visitas y tarda cerca de un minuto en
despertar (el sitio lo avisa y, si no responde, usa su copia estática). Hay 750 horas gratis de
instancia al mes por cuenta; el tiempo dormido no cuenta. El sitio estático no se duerme.

## 3b. Publicar la API a mano (sin Blueprint)

1. Suba el proyecto a GitHub. Los `.joblib` de `api/modelos/` **sí** van en el repositorio; la
   carpeta `secretos/` **no** (está en `.gitignore`).
2. Render → *New Web Service* → el repositorio.
3. **Root Directory:** `api`
4. **Build Command:** `pip install -r requirements.txt`
5. **Start Command:** `uvicorn app:app --host 0.0.0.0 --port $PORT`
6. **Environment → Environment Variables:**

| Variable | Valor |
|---|---|
| `PYTHON_VERSION` | La que imprimió `entrenar` (`3.12.10`) |
| `GROQ_API_KEY` | Clave creada en console.groq.com. Solo aquí: nunca en el chat, en GitHub ni en el HTML |
| `ORIGENES` | Dirección del sitio publicado, sin `/` final (CORS) |
| `DOCS_ACTIVAS` | `false` en producción para ocultar `/docs` |
| `AGENTE_ACTIVO` | `false` apaga el agente sin redesplegar código (interruptor de emergencia) |
| `AGENTE_MODELO` | Opcional; por defecto `openai/gpt-oss-120b` |
| `AGENTE_URL`, `AGENTE_API_KEY`, `AGENTE_TIMEOUT` | Opcionales; solo para cambiar de proveedor LLM (ver sección 7) |
| `AGENTE_MAX_POR_MIN`, `AGENTE_MAX_POR_DIA`, `AGENTE_MAX_GLOBAL_DIA` | Opcionales; límites de mensajes (20 / 100 / 300) |

   **No** defina `API_KEY`: el sitio es público y no puede guardar una clave secreta.

7. **Environment → Secret Files:** cree `instrucciones.txt` y pegue el contenido de
   `secretos/instrucciones.txt`. Render lo deja en `/etc/secrets/instrucciones.txt` y la API lo lee
   desde allí. Sin ese archivo el agente usa unas instrucciones básicas incluidas en `app.py`.
8. Pruebe `https://<su-api>.onrender.com/` y luego una pregunta en la página del agente.

## 4. Publicar el sitio

Render *Static Site* (Root Directory `sitio_web`, sin build) o GitHub Pages. Si la dirección de la
API no es `https://api-marketlens.onrender.com`, cámbiela en la constante `API` de
`sitio_web/js/app.js` y de `sitio_web/agente.html`.

Al publicar una versión nueva del sitio, suba el número `?v=` de los enlaces a `estilos.css` y a
los `.js` en los HTML, para que los navegadores no muestren la versión guardada en caché.

## 5. Seguridad y privacidad del agente

* La clave del proveedor LLM (hoy Groq) vive solo en Render. Si se expone, revóquela en el
  proveedor y cree otra.
* Las instrucciones completas no se publican; el repositorio solo tiene una versión básica.
* La API no guarda conversaciones; el historial vive en el navegador. Los mensajes se envían al
  proveedor LLM, hoy Groq (explicado en `privacidad.html`; si cambia de proveedor, actualice esa
  página y la nota del chat en `sitio_web/js/chat.js` y `agente.html`).
* Límites por IP y globales en memoria, más `AGENTE_ACTIVO` para apagarlo.
* El agente solo responde sobre Ecopetrol, Bancolombia y la metodología; consulta los datos con dos
  herramientas (`consultar_proyeccion`, `consultar_desempeno`) en vez de inventarlos, y no da
  recomendaciones de inversión.

## 6. Diagramas

Los diagramas se hicieron con Archify. Sus fuentes están en `docs/diagramas/fuentes/*.json`; los SVG
de `docs/diagramas/` se copian a `sitio_web/img/` para el sitio.

## 7. Cambiar el proveedor del modelo de lenguaje

El agente usa el cliente `openai` contra cualquier API **compatible con OpenAI** que acepte llamadas
a herramientas (*tool calling*). Groq es el valor por defecto y lo que está publicado hoy; cambiar de
proveedor es solo configuración:

| Proveedor | `AGENTE_URL` | Clave | `AGENTE_MODELO` (ejemplo) |
|---|---|---|---|
| Groq (por defecto) | *(sin definir)* `https://api.groq.com/openai/v1` | `GROQ_API_KEY` o `AGENTE_API_KEY` | `openai/gpt-oss-120b` |
| OpenRouter | `https://openrouter.ai/api/v1` | `AGENTE_API_KEY` (clave de openrouter.ai; obligatoria) | `openai/gpt-oss-120b` u otro con herramientas |
| Ollama (local) | `http://localhost:11434/v1` | `AGENTE_API_KEY=local` (no se valida) | `gpt-oss:20b`, `qwen2.5:7b` |
| LM Studio (local) | `http://localhost:1234/v1` | `AGENTE_API_KEY=local` | el nombre que muestre LM Studio |

A tener en cuenta:

* **La clave de Groq no viaja a otros proveedores.** `GROQ_API_KEY` solo se usa cuando `AGENTE_URL`
  apunta a Groq. Con otra dirección hay que definir `AGENTE_API_KEY`; si falta, el agente responde
  503 ("no configurado") en lugar de enviar la clave de Groq a un tercero.
* **Modelo con herramientas.** Sin *tool calling* el agente no puede consultar el modelo de MarketLens.
  Los modelos pequeños (7-8B) usan peor las herramientas y escriben peor en español: pruébelos con
  las preguntas típicas antes de publicarlos.
* **Un modelo local no corre en Render gratis** (512 MB de RAM) ni Render puede llegar a su
  computador: sirve para desarrollo, o para producción en un servidor propio al que apunte `AGENTE_URL`.
* **Tiempo de espera.** En CPU una respuesta puede superar los 30 s: suba `AGENTE_TIMEOUT`.
* `reasoning_effort: "low"` solo se envía a Groq con modelos `gpt-oss`; con otros proveedores se omite.
* **Privacidad.** Actualice `privacidad.html`, la nota del chat (`sitio_web/js/chat.js`) y
  `agente.html` con el proveedor nuevo. Con un modelo local los mensajes no salen de su servidor.

Para probar otro proveedor en local, defínalo en la terminal antes de levantar la API:

```powershell
$env:AGENTE_URL = "http://localhost:11434/v1"; $env:AGENTE_API_KEY = "local"; $env:AGENTE_MODELO = "qwen2.5:7b"
```

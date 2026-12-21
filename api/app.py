"""API de MarketLens: proyección del retorno a 5 días (Ecopetrol y Bancolombia) y agente.

Local:   uvicorn app:app --reload        (desde la carpeta api/)
Render:  Root Directory = api, Build = pip install -r requirements.txt,
         Start = uvicorn app:app --host 0.0.0.0 --port $PORT
Variables de entorno: ver docs/04_publicacion.md
"""

import json
import logging
import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Literal

import joblib
import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

CARPETA_MODELOS = Path(__file__).parent / "modelos"
PAQUETES = {p["activo"]: p for p in (joblib.load(r) for r in sorted(CARPETA_MODELOS.glob("modelo_*.joblib")))}

NIVEL_PUBLICADO = 0.9
AVISO = ("MarketLens es un proyecto académico. El pronóstico puede fallar, no es una recomendación "
         "de inversión ni promete ganancias.")

DOCS = os.getenv("DOCS_ACTIVAS", "true").lower() == "true"
app = FastAPI(
    title="API de MarketLens",
    docs_url="/docs" if DOCS else None,
    redoc_url=None,
    openapi_url="/openapi.json" if DOCS else None,
)

# CORS: qué sitios web pueden llamar la API desde el navegador.
# En Render defina ORIGENES con la dirección de su sitio (sin "/" al final).
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("ORIGENES", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-API-Key"],
)


def verificar_clave(x_api_key: str = Header(default="")):
    # Solo se exige si en el servidor existe la variable API_KEY
    clave = os.getenv("API_KEY")
    if clave and x_api_key != clave:
        raise HTTPException(status_code=401, detail="Clave no válida")


# ---------------------------------------------------------------- Límites de uso (sesión 9)

LIMITES = {
    "agente": (int(os.getenv("AGENTE_MAX_POR_MIN", "20")),
               int(os.getenv("AGENTE_MAX_POR_DIA", "100")),
               int(os.getenv("AGENTE_MAX_GLOBAL_DIA", "300"))),
    "consulta": (int(os.getenv("CONSULTA_MAX_POR_MIN", "30")),
                 int(os.getenv("CONSULTA_MAX_POR_DIA", "500")),
                 int(os.getenv("CONSULTA_MAX_GLOBAL_DIA", "3000"))),
}
registros = {n: defaultdict(deque) for n in LIMITES}
contadores = {n: {"dia": "", "n": 0} for n in LIMITES}


def ip_cliente(request: Request) -> str:
    # Render agrega la IP real al final de X-Forwarded-For; las entradas anteriores
    # las puede escribir el visitante, por eso se usa la última.
    partes = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
    if partes:
        return partes[-1]
    return request.client.host if request.client else "desconocida"


def limitar(request: Request, nombre: str):
    por_min, por_dia, por_dia_global = LIMITES[nombre]
    registro, cont = registros[nombre], contadores[nombre]
    ahora = time.time()
    hoy = time.strftime("%Y-%m-%d", time.gmtime(ahora))
    if cont["dia"] != hoy:
        cont.update(dia=hoy, n=0)
    if cont["n"] >= por_dia_global:
        raise HTTPException(429, "El servicio alcanzó su límite diario. Intente mañana.")
    cola = registro[ip_cliente(request)]
    while cola and ahora - cola[0] > 86400:
        cola.popleft()
    if len(cola) >= por_dia or sum(1 for t in cola if ahora - t < 60) >= por_min:
        raise HTTPException(429, "Demasiadas consultas. Espere un momento e intente de nuevo.")
    cola.append(ahora)
    cont["n"] += 1
    if len(registro) > 5000:
        for k in [k for k, v in registro.items() if not v or ahora - v[-1] > 86400]:
            del registro[k]


def limitar_consulta(request: Request):
    limitar(request, "consulta")


# ---------------------------------------------------------------- Modelo

def paquete_de(activo: str) -> dict:
    if activo not in PAQUETES:
        raise HTTPException(status_code=404, detail=f"Activo no disponible. Opciones: {list(PAQUETES)}")
    return PAQUETES[activo]


def nivel_disponible(paquete: dict, nivel: float) -> float:
    for nv in paquete["cuantiles_residuo"]:
        if abs(nv - nivel) < 1e-9:
            return nv
    raise HTTPException(status_code=422, detail=f"Nivel no disponible. Opciones: {list(paquete['cuantiles_residuo'])}")


def intervalo(paquete: dict, esperado: float, nivel: float) -> dict:
    inf, sup = paquete["cuantiles_residuo"][nivel_disponible(paquete, nivel)]
    return {"nivel": nivel, "inferior": round(esperado + inf, 5), "superior": round(esperado + sup, 5)}


def resumen_backtest(paquete: dict) -> dict:
    m = paquete["metricas_backtest"]
    return {
        "mae": round(m["mae"], 5),
        "r2_vs_pronosticar_cero": round(m["r2_oos"], 4),
        "r2_vs_media_historica": round(m["r2_vs_media"], 4) if "r2_vs_media" in m else None,
        "p_valor_vs_cero": round(m["dm_p"], 3),
        "p_valor_vs_media": round(m["dm_p_media"], 3),
        "acierto_direccion": round(m["acierto_direccion"], 4),
        "cobertura": {k.removeprefix("cobertura_"): round(v, 4) for k, v in m.items() if k.startswith("cobertura_")},
        # Veredicto por nivel: "calibrado" solo si la cobertura queda a ±5 puntos del nivel.
        # Cubrir de más ("demasiado ancho") también es descalibración.
        "calibracion": {k.removeprefix("calibracion_"): v for k, v in m.items() if k.startswith("calibracion_")},
        "senal_validada": paquete["senal_validada"],
    }


def calcular_pronostico(activo: str, nivel: float = NIVEL_PUBLICADO) -> dict:
    p = paquete_de(activo)
    pr = p["pronostico"]
    rango = intervalo(p, pr["retorno_esperado"], nivel)
    precio = pr["precio_base"]
    return {
        "activo": activo,
        "fecha_base": pr["fecha_base"],
        "fecha_objetivo_aprox": pr["fecha_objetivo_aprox"],
        "precio_base": round(precio, 4),
        "horizonte_dias": p["horizonte"],
        "retorno_esperado": round(pr["retorno_esperado"], 5),
        "intervalo": rango,
        "precio_rango": {"inferior": round(precio * (1 + rango["inferior"]), 2),
                         "superior": round(precio * (1 + rango["superior"]), 2)},
        "backtest": resumen_backtest(p),
        "aviso": AVISO,
    }


@app.get("/")
def inicio():
    return {"estado": "API de MarketLens en funcionamiento", "activos": list(PAQUETES)}


@app.get("/activos")
def activos():
    return [
        {"activo": a, "modelo": p["nombre_modelo"], "datos_hasta": p["datos"]["hasta"],
         "entrenado": p["fecha_entrenamiento"], "backtest": resumen_backtest(p)}
        for a, p in PAQUETES.items()
    ]


@app.get("/pronostico/{activo}", dependencies=[Depends(verificar_clave), Depends(limitar_consulta)])
def pronostico(activo: str, nivel: float = Query(NIVEL_PUBLICADO)):
    """Proyección precalculada para el último cierre con datos (se actualiza al reentrenar)."""
    return calcular_pronostico(activo, nivel)


@app.get("/analisis/{activo}", dependencies=[Depends(limitar_consulta)])
def analisis(activo: str):
    """Análisis del error del backtest (el mismo que muestra el sitio)."""
    return paquete_de(activo)["analisis"]


class Variables(BaseModel):
    variables: dict[str, float] = Field(
        examples=[{"ret_activo_5d": 0.01, "vol_activo_20d": 0.02, "ret_wti_5d": -0.03,
                   "ret_usdcop_5d": 0.005, "curva_10y_2y": 0.5}]
    )
    nivel: float = NIVEL_PUBLICADO


@app.post("/predecir/{activo}", dependencies=[Depends(verificar_clave), Depends(limitar_consulta)])
def predecir(activo: str, entrada: Variables):
    """Escenario 'qué pasaría si': el usuario entrega las variables y el modelo responde."""
    p = paquete_de(activo)
    faltan = [v for v in p["variables"] if v not in entrada.variables]
    if faltan:
        raise HTTPException(status_code=422, detail=f"Faltan variables: {faltan}")
    datos = {v: entrada.variables[v] for v in p["variables"]}
    fuera = [v for v in p["variables"] if not p["rangos"][v][0] <= datos[v] <= p["rangos"][v][1]]
    esperado = float(p["modelo"].predict(pd.DataFrame([datos])[p["variables"]])[0])
    return {
        "activo": activo,
        "retorno_esperado": round(esperado, 5),
        "intervalo": intervalo(p, esperado, entrada.nivel),
        "variables_fuera_de_rango": fuera,
        "aviso": AVISO,
    }


# ---------------------------------------------------------------- Agente (sesión 9)

# Proveedor del modelo de lenguaje: cualquiera con API compatible con OpenAI (chat completions con
# herramientas). Por defecto Groq; para OpenRouter, Ollama, LM Studio o vLLM basta con cambiar
# AGENTE_URL, AGENTE_MODELO y la clave (AGENTE_API_KEY). Ver docs/04_publicacion.md.
URL_GROQ = "https://api.groq.com/openai/v1"
MODELO_AGENTE = os.getenv("AGENTE_MODELO", "openai/gpt-oss-120b")
INSTRUCCIONES_BASE = ("Eres el asistente de MarketLens. Responde en español, en texto plano y en pocas "
                      "frases. No das recomendaciones de inversión.")
RUTA_SECRETA = Path("/etc/secrets/instrucciones.txt")


def instrucciones() -> str:
    # Las instrucciones completas viven fuera del repositorio: variable INSTRUCCIONES, Secret
    # File de Render (/etc/secrets/instrucciones.txt) o, en local, INSTRUCCIONES_RUTA.
    texto = os.getenv("INSTRUCCIONES", "").strip()
    if texto:
        return texto
    for ruta in (RUTA_SECRETA, Path(os.getenv("INSTRUCCIONES_RUTA", "") or "/nonexistent")):
        try:
            texto = ruta.read_text(encoding="utf-8").strip()
        except OSError:
            continue
        if texto:
            return texto
    return INSTRUCCIONES_BASE


_ACTIVO = {"type": "string", "enum": ["ecopetrol", "bancolombia"],
           "description": "Activo: ecopetrol (ADR EC) o bancolombia (ADR CIB)"}
HERRAMIENTAS = [
    {
        "type": "function",
        "function": {
            "name": "consultar_proyeccion",
            "description": ("Proyección vigente a 5 días hábiles de un activo: retorno esperado, intervalo del "
                            "90 %, rango de precio equivalente, fecha de los datos y si la señal está validada."),
            "parameters": {"type": "object", "properties": {"activo": _ACTIVO}, "required": ["activo"]},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "consultar_desempeno",
            "description": ("Resultados del backtest walk-forward de un activo: error frente a los modelos "
                            "ingenuos, cobertura y ancho del intervalo, desempeño por régimen de volatilidad "
                            "y por semestre, peores fallos, peso de cada variable y periodo de datos."),
            "parameters": {"type": "object", "properties": {"activo": _ACTIVO}, "required": ["activo"]},
        },
    },
]


def consultar_desempeno(activo: str) -> dict:
    p = paquete_de(activo)
    an = p["analisis"]
    return {
        "activo": activo, "modelo": p["nombre_modelo"], "datos": p["datos"],
        "variables": an.get("importancia", []), "resumen": an["resumen"],
        "por_volatilidad": an["por_volatilidad"], "por_periodo": an["por_periodo"],
        "peores_fallos": an["peores_fallos"], "senal_validada": p["senal_validada"],
        "nota": ("Retornos y errores en fracción (0.05 = 5 %). p-valor < 0.05 = mejora significativa. "
                 "resumen.calibracion: el rango está calibrado solo si su cobertura queda a ± "
                 "tolerancia_cobertura del nivel; cubrir de más significa un rango demasiado ancho, "
                 "no un acierto."),
    }


def ejecutar_herramienta(nombre: str, argumentos: str) -> dict:
    try:
        args = json.loads(argumentos or "{}")
        if nombre == "consultar_proyeccion":
            return calcular_pronostico(args["activo"])
        if nombre == "consultar_desempeno":
            return consultar_desempeno(args["activo"])
        return {"error": "Herramienta desconocida."}
    except HTTPException as e:
        return {"error": str(e.detail)}
    except (ValueError, TypeError, KeyError):
        return {"error": "Argumentos no válidos. Use activo = ecopetrol o bancolombia."}


class Mensaje(BaseModel):
    rol: Literal["usuario", "agente"]
    contenido: str = Field(min_length=1, max_length=500)


class Conversacion(BaseModel):
    mensajes: list[Mensaje] = Field(min_length=1, max_length=12)
    idioma: Literal["es", "en"] = "es"  # idioma de la página desde la que se pregunta


# Se agrega al final de las instrucciones cuando la pregunta llega desde la versión en inglés.
INSTRUCCION_INGLES = (
    "\n\nLANGUAGE OVERRIDE: the user is on the English version of the site. Reply in natural, native "
    "English (not a translation of Spanish phrasing), plain text, using a decimal point and no space "
    "before the percent sign (3.9%). Keep every other rule above. Site section names in English: "
    "Forecast, Error analysis, How we forecast, Training, How it's built, and the GitHub repository. "
    "If the user writes in Spanish, answer in Spanish."
)


def url_proveedor() -> str:
    return os.getenv("AGENTE_URL", URL_GROQ)


def clave_proveedor() -> str | None:
    """AGENTE_API_KEY sirve para cualquier proveedor. GROQ_API_KEY se mantiene por compatibilidad,
    pero solo se usa si el destino es Groq: así un AGENTE_URL nuevo sin su propia clave no le
    entrega la clave de Groq a otro proveedor (el agente responde 503 "no configurado").
    Un servidor local (Ollama, LM Studio) no valida la clave, pero el cliente exige un texto."""
    clave = os.getenv("AGENTE_API_KEY")
    if clave:
        return clave
    return os.getenv("GROQ_API_KEY") if url_proveedor() == URL_GROQ else None


def parametros_extra() -> dict:
    # reasoning_effort es propio de Groq para gpt-oss; otros proveedores lo nombran distinto o no lo aceptan.
    return {"reasoning_effort": "low"} if "gpt-oss" in MODELO_AGENTE and url_proveedor() == URL_GROQ else {}


def crear_cliente(clave: str):
    from openai import OpenAI  # import diferido: la API funciona aunque el agente no se use
    return OpenAI(api_key=clave, base_url=url_proveedor(),
                  timeout=float(os.getenv("AGENTE_TIMEOUT", "30")))


@app.post("/agente")
def agente(c: Conversacion, request: Request):
    from openai import RateLimitError

    if os.getenv("AGENTE_ACTIVO", "true").lower() == "false":
        raise HTTPException(503, "El agente está temporalmente fuera de servicio.")
    clave = clave_proveedor()
    if not clave:
        raise HTTPException(503, "El agente no está configurado.")
    if c.mensajes[-1].rol != "usuario":
        raise HTTPException(422, "El último mensaje debe ser del usuario.")
    limitar(request, "agente")

    cliente = crear_cliente(clave)
    sistema = instrucciones() + (INSTRUCCION_INGLES if c.idioma == "en" else "")
    mensajes = [{"role": "system", "content": sistema}] + [
        {"role": "user" if m.rol == "usuario" else "assistant", "content": m.contenido}
        for m in c.mensajes
    ]
    extra = parametros_extra()
    try:
        for _ in range(5):
            r = cliente.chat.completions.create(
                model=MODELO_AGENTE, messages=mensajes, tools=HERRAMIENTAS,
                tool_choice="auto", max_tokens=800, temperature=0.3,  # max_tokens: lo aceptan todos
                extra_body=extra)
            msg = r.choices[0].message
            if not msg.tool_calls:
                texto = (msg.content or "").strip()
                return {"respuesta": texto or "No pude generar una respuesta. Intente reformular la pregunta."}
            mensajes.append({
                "role": "assistant", "content": msg.content or "",
                "tool_calls": [{"id": t.id, "type": "function",
                                "function": {"name": t.function.name, "arguments": t.function.arguments}}
                               for t in msg.tool_calls]})
            for t in msg.tool_calls:
                mensajes.append({
                    "role": "tool", "tool_call_id": t.id, "name": t.function.name,
                    "content": json.dumps(ejecutar_herramienta(t.function.name, t.function.arguments),
                                          ensure_ascii=False)})
        return {"respuesta": "La consulta requirió demasiados pasos. Intente con una pregunta más simple."}
    except RateLimitError:
        raise HTTPException(503, "El agente está saturado. Intente de nuevo en unos minutos.")
    except Exception:
        logging.exception("Error al consultar el modelo del agente")
        raise HTTPException(502, "No fue posible consultar al agente. Intente de nuevo.")

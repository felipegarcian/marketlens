"""Paso 5 del pipeline: entrenar el modelo final y guardarlo como paquete para la API.

El paquete (``api/modelos/modelo_<activo>.joblib``) trae todo lo que la API necesita, sin
depender de este código: el modelo, las variables y su orden, los cuantiles de los residuos
fuera de muestra (para el intervalo), las métricas del backtest y el pronóstico del último
cierre disponible.

    python -m retorno5d.entrenar                       # ecopetrol, ridge, features notebook
    python -m retorno5d.entrenar --todos --descargar   # refresca datos y entrena ambos activos
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime
from importlib.metadata import version
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn

from . import analisis, config, datos, features, metricas, modelos, validacion


def resumen_mercado(serie: pd.Series, dias: int = 252, es_tasa: bool = False) -> dict:
    """Últimos ``dias`` cierres de una serie, con su variación diaria y semanal y su rango.

    Para una tasa (en puntos porcentuales) la variación es una diferencia, no un retorno.
    """
    s = serie.dropna().iloc[-dias:]
    cambio = (lambda a, b: a - b) if es_tasa else (lambda a, b: a / b - 1)
    return {
        "fechas": [d.strftime("%Y-%m-%d") for d in s.index],
        "valores": [round(float(v), 4) for v in s],
        "ultimo": float(s.iloc[-1]),
        "fecha": s.index[-1].strftime("%Y-%m-%d"),
        "var_1d": float(cambio(s.iloc[-1], s.iloc[-2])),
        "var_5d": float(cambio(s.iloc[-1], s.iloc[-6])),
        "minimo": float(s.min()),
        "maximo": float(s.max()),
        "es_tasa": es_tasa,
    }


# Variables del modelo que el sitio muestra como contexto de mercado.
CONTEXTO = {
    "WTI_Crude": ("WTI", "Petróleo WTI", False),
    "USD_COP": ("USD/COP", "Dólar en pesos", False),
    "SP500_Close": ("S&P 500", "Bolsa de EE. UU.", False),
    "T10Y2Y": ("10A–2A", "Curva de tasas EE. UU.", True),
}


def contexto_mercado(crudo: pd.DataFrame, dias: int = 130) -> list[dict]:
    return [{"simbolo": s, "nombre": n, **resumen_mercado(crudo[c], dias, tasa)}
            for c, (s, n, tasa) in CONTEXTO.items() if c in crudo]


def entrenar(activo: str = "ecopetrol", nombre_modelo: str = "ridge", conjunto: str = "notebook",
             horizonte: int = config.HORIZONTE, niveles=config.NIVELES_INTERVALO,
             crudo: pd.DataFrame | None = None) -> dict:
    crudo = datos.cargar() if crudo is None else crudo
    variables = config.CONJUNTOS_FEATURES[conjunto]
    tabla = features.construir_dataset(crudo, activo, horizonte)
    X, y, X_ultimo = features.separar(tabla, variables)

    # 1. Backtest: métricas honestas y residuos fuera de muestra para el intervalo.
    kw = dict(horizonte=horizonte, niveles=niveles)
    res = validacion.walk_forward(X, y, lambda: modelos.crear(nombre_modelo), **kw)
    res_ref = validacion.walk_forward(X, y, lambda: modelos.crear("cero"), **kw)
    res_media = validacion.walk_forward(X, y, lambda: modelos.crear("media"), **kw)
    m, m_ref = metricas.evaluar(res, horizonte), metricas.evaluar(res_ref, horizonte)
    residuos = (res["real"] - res["prediccion"]).to_numpy()
    frente_media = metricas.comparar_con_base(res, res_media, horizonte)
    m["r2_vs_media"], m["dm_p_media"] = frente_media["r2"], frente_media["dm_p"]
    cuantiles = {
        nv: (float(np.quantile(residuos, (1 - nv) / 2)), float(np.quantile(residuos, (1 + nv) / 2)))
        for nv in niveles
    }

    # 2. Modelo final con todas las filas cuyo objetivo ya se conoce.
    modelo = modelos.crear(nombre_modelo).fit(X, y)

    # 3. Pronóstico para el último cierre (las features existen aunque el objetivo no).
    fecha_base = X_ultimo.index[-1]
    esperado = float(modelo.predict(X_ultimo)[0])
    # Solo hay "señal" si el modelo le gana con significancia a ambas referencias ingenuas.
    senal_validada = bool(m["r2_oos"] > 0 and m["r2_vs_media"] > 0
                          and m["dm_p"] < 0.05 and m["dm_p_media"] < 0.05)

    # 4. Análisis del error para el sitio y el agente.
    informe = analisis.construir(res, res_ref, res_media, tabla["vol_activo_20d"], horizonte,
                                 config.PASO_REENTRENO, config.NIVEL_PUBLICADO)
    informe["importancia"] = analisis.importancia(modelo, variables, X)

    return {
        "activo": activo,
        "columna_precio": config.ACTIVOS[activo],
        "modelo": modelo,
        "nombre_modelo": nombre_modelo,
        "variables": variables,
        "rangos": {c: (float(X[c].min()), float(X[c].max())) for c in variables},
        "horizonte": horizonte,
        "cuantiles_residuo": cuantiles,
        "metricas_backtest": m,
        "metricas_referencia_cero": m_ref,
        "senal_validada": senal_validada,
        "pronostico": {
            "fecha_base": str(fecha_base.date()),
            "fecha_objetivo_aprox": str((fecha_base + pd.offsets.BDay(horizonte)).date()),
            "precio_base": float(tabla.loc[fecha_base, "precio"]),
            "retorno_esperado": esperado,
            "variables": {c: float(X_ultimo.iloc[0][c]) for c in variables},
        },
        "analisis": informe,
        "mercado": {**resumen_mercado(crudo[config.ACTIVOS[activo]]),
                    "vol_20d": float(tabla["vol_activo_20d"].iloc[-1])},
        "datos": {"desde": str(X.index[0].date()), "hasta": str(fecha_base.date()), "filas": len(X)},
        "fecha_entrenamiento": datetime.now().isoformat(timespec="seconds"),
        "version_sklearn": sklearn.__version__,
    }


def guardar(paquete: dict, carpeta: Path = config.CARPETA_MODELOS_API) -> Path:
    carpeta.mkdir(parents=True, exist_ok=True)
    ruta = carpeta / f"modelo_{paquete['activo']}.joblib"
    joblib.dump(paquete, ruta, compress=3)
    # Verificación: el archivo recargado predice lo mismo.
    recargado = joblib.load(ruta)
    X = pd.DataFrame([paquete["pronostico"]["variables"]])[paquete["variables"]]
    assert np.allclose(recargado["modelo"].predict(X), paquete["modelo"].predict(X))
    return ruta


def resumen_publico(paquete: dict) -> dict:
    """Lo que el sitio puede mostrar sin llamar a la API (sin el objeto del modelo)."""
    nivel = config.NIVEL_PUBLICADO
    inf, sup = paquete["cuantiles_residuo"][nivel]
    pr = paquete["pronostico"]
    return {
        "activo": paquete["activo"],
        "modelo": paquete["nombre_modelo"],
        "variables": [{"variable": v, "nombre": config.NOMBRES_VARIABLES.get(v, v)} for v in paquete["variables"]],
        "datos": paquete["datos"],
        "entrenado": paquete["fecha_entrenamiento"],
        "senal_validada": paquete["senal_validada"],
        "pronostico": {**{k: v for k, v in pr.items() if k != "variables"},
                       "nivel": nivel, "inferior": pr["retorno_esperado"] + inf,
                       "superior": pr["retorno_esperado"] + sup},
        "analisis": paquete["analisis"],
        "mercado": paquete.get("mercado"),
    }


def exportar_sitio(paquetes: list[dict], ruta: Path = config.RAIZ / "sitio_web" / "datos" / "marketlens.js",
                   contexto: list[dict] | None = None) -> Path:
    """Escribe los datos del análisis como JavaScript (``window.MARKETLENS``).

    Se usa un .js y no un .json para que el sitio también funcione abierto como archivo
    (``file://``), donde el navegador bloquea ``fetch`` de archivos locales.
    """
    import json

    contenido = {"generado": datetime.now().isoformat(timespec="seconds"),
                 "activos": {p["activo"]: resumen_publico(p) for p in paquetes},
                 "contexto": contexto or []}
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text("// Generado por: python -m retorno5d.entrenar --todos. No editar a mano.\n"
                    f"window.MARKETLENS = {json.dumps(contenido, ensure_ascii=False)};\n", encoding="utf-8")
    return ruta


def escribir_requirements_api(ruta: Path = config.RAIZ / "api" / "requirements.txt") -> None:
    """Fija en la API las mismas versiones con que se entrenó (igual que en la sesión 8).
    ``openai`` es el cliente con el que el agente habla con el proveedor LLM (Groq por defecto)."""
    librerias = ["fastapi", "uvicorn", "joblib", "scikit-learn", "pandas", "numpy", "openai"]
    ruta.write_text("".join(f"{n}=={version(n)}\n" for n in librerias), encoding="utf-8")


def main(argv=None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--activo", default="ecopetrol", choices=list(config.ACTIVOS))
    p.add_argument("--todos", action="store_true", help="Entrenar todos los activos")
    # Las referencias (cero/media) usan una clase propia que la API no puede cargar sin este
    # paquete; para publicar solo se permiten modelos de scikit-learn.
    p.add_argument("--modelo", default="ridge",
                   choices=[m for m in modelos.MODELOS if m not in modelos.REFERENCIAS])
    p.add_argument("--features", default="notebook", choices=list(config.CONJUNTOS_FEATURES))
    p.add_argument("--descargar", action="store_true", help="Descargar datos frescos antes de entrenar")
    args = p.parse_args(argv)

    crudo = datos.descargar() if args.descargar else datos.cargar()
    for activo in (config.ACTIVOS if args.todos else [args.activo]):
        paquete = entrenar(activo, args.modelo, args.features, crudo=crudo)
        ruta = guardar(paquete)
        m, pr = paquete["metricas_backtest"], paquete["pronostico"]
        print(f"[{activo}] guardado {ruta.relative_to(config.RAIZ)} ({ruta.stat().st_size/1024:.0f} KB)")
        print(f"  Backtest: MAE {m['mae']*100:.2f}% | R2 vs cero {m['r2_oos']:+.4f} | "
              f"R2 vs media {m['r2_vs_media']:+.4f} | DM p={m['dm_p']:.3f} | "
              f"cobertura 90% {m['cobertura_90']*100:.1f}% ({m['calibracion_90']})")
        print(f"  Pronóstico {pr['fecha_base']} -> {pr['fecha_objetivo_aprox']}: "
              f"{pr['retorno_esperado']*100:+.2f}% | señal validada: {paquete['senal_validada']}")
    # El sitio muestra todos los activos que tengan paquete, no solo los recién entrenados.
    todos = [joblib.load(r) for r in sorted(config.CARPETA_MODELOS_API.glob("modelo_*.joblib"))]
    print(f"Datos del sitio: {exportar_sitio(todos, contexto=contexto_mercado(crudo)).relative_to(config.RAIZ)}")
    escribir_requirements_api()
    print(f"PYTHON_VERSION para Render: {sys.version.split()[0]}")


if __name__ == "__main__":
    main()

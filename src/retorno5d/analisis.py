"""Análisis del error del backtest: lo que el sitio muestra y lo que el agente consulta.

Responde las tres preguntas de MarketLens:
1. ¿Se le gana a un modelo ingenuo?           -> ``resumen`` (MAE vs. cero y media, Diebold-Mariano)
2. ¿Qué tan anchos son los márgenes de error?  -> ``resumen`` (ancho y cobertura), ``histograma``
3. ¿Cuándo deja de servir el modelo?           -> ``por_volatilidad``, ``por_periodo``, ``cobertura_movil``
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from . import config, metricas

VENTANA_COBERTURA = 60  # días para la cobertura móvil


def _r(v, d=5):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else round(float(v), d)


def importancia(modelo, variables: list[str], X: pd.DataFrame) -> list[dict]:
    """Peso de cada variable: coeficiente por desviación estándar (lineales) o importancia (árboles)."""
    final = modelo[-1] if hasattr(modelo, "steps") else modelo
    if hasattr(final, "coef_"):
        coef = np.asarray(final.coef_, dtype=float)
        if not hasattr(modelo, "steps"):  # sin estandarizar: llevar a "efecto de 1 desviación"
            coef = coef * X[variables].std().to_numpy()
        tipo = "efecto de subir 1 desviación estándar (en retorno)"
    elif hasattr(final, "feature_importances_"):
        coef, tipo = np.asarray(final.feature_importances_, dtype=float), "importancia relativa"
    else:
        return []
    filas = [{"variable": v, "nombre": config.NOMBRES_VARIABLES.get(v, v), "valor": _r(c, 6), "tipo": tipo}
             for v, c in zip(variables, coef)]
    return sorted(filas, key=lambda f: -abs(f["valor"]))


def construir(res: pd.DataFrame, res_cero: pd.DataFrame, res_media: pd.DataFrame,
              volatilidad: pd.Series, horizonte: int, paso: int, nivel: float = 0.90) -> dict:
    et = int(round(nivel * 100))
    inf, sup = res[f"inf_{et}"], res[f"sup_{et}"]
    real, pred = res["real"], res["prediccion"]
    error = real - pred
    dentro = real.between(inf, sup)
    e_cero, e_media = real - res_cero["prediccion"], real - res_media["prediccion"]
    m = metricas.evaluar(res, horizonte)

    resumen = {
        "nivel": nivel,
        "prueba_desde": str(res.index[0].date()),
        "prueba_hasta": str(res.index[-1].date()),
        "dias_prueba": len(res),
        "reentrenamientos": math.ceil(len(res) / paso),
        "mae_modelo": _r(m["mae"]),
        "mae_cero": _r(e_cero.abs().mean()),
        "mae_media": _r(e_media.abs().mean()),
        "rmse_modelo": _r(m["rmse"]),
        "r2_vs_cero": _r(m["r2_oos"], 4),
        "r2_vs_media": _r(metricas.r2_relativo(real, pred, res_media["prediccion"]), 4),
        "p_valor_vs_cero": _r(m["dm_p"], 3),
        "p_valor_vs_media": _r(metricas.diebold_mariano(error.to_numpy(), e_media.to_numpy(), horizonte), 3),
        "acierto_direccion": _r(m["acierto_direccion"], 4),
        "dias_al_alza": _r((real > 0).mean(), 4),
        "cobertura": _r(dentro.mean(), 4),
        # Cubrir de más también es fallar: el rango es más ancho de lo necesario.
        "calibracion": metricas.veredicto_cobertura(float(dentro.mean()), nivel),
        "tolerancia_cobertura": metricas.TOLERANCIA_COBERTURA,
        "ancho_promedio": _r((sup - inf).mean()),
        "error_p05": _r(error.quantile(0.05)),
        "error_p95": _r(error.quantile(0.95)),
        "fallos_arriba": int((real > sup).sum()),
        "fallos_abajo": int((real < inf).sum()),
    }

    serie = {
        "fechas": [d.strftime("%Y-%m-%d") for d in res.index],
        "real": [_r(v, 4) for v in real],
        "prediccion": [_r(v, 4) for v in pred],
        "inferior": [_r(v, 4) for v in inf],
        "superior": [_r(v, 4) for v in sup],
    }

    movil = dentro.astype(float).rolling(VENTANA_COBERTURA).mean().dropna()
    cobertura_movil = {"ventana": VENTANA_COBERTURA,
                       "fechas": [d.strftime("%Y-%m-%d") for d in movil.index],
                       "valor": [_r(v, 4) for v in movil]}

    vol = volatilidad.reindex(res.index)
    grupos = pd.qcut(vol, 3, labels=["baja", "media", "alta"])
    por_volatilidad = []
    for g in ["baja", "media", "alta"]:
        s = grupos == g
        por_volatilidad.append({
            "regimen": g, "dias": int(s.sum()),
            "vol_diaria_desde": _r(vol[s].min(), 4), "vol_diaria_hasta": _r(vol[s].max(), 4),
            "cobertura": _r(dentro[s].mean(), 4), "mae_modelo": _r(error[s].abs().mean()),
            "mae_cero": _r(e_cero[s].abs().mean()), "ancho_promedio": _r((sup - inf)[s].mean()),
        })

    semestre = [f"{d.year}-S{1 if d.month <= 6 else 2}" for d in res.index]
    por_periodo = []
    for p, idx in pd.Series(range(len(res)), index=semestre).groupby(level=0):
        s = idx.to_numpy()
        por_periodo.append({
            "periodo": p, "dias": len(s), "cobertura": _r(dentro.iloc[s].mean(), 4),
            "mae_modelo": _r(error.iloc[s].abs().mean()), "mae_cero": _r(e_cero.iloc[s].abs().mean()),
            "mae_media": _r(e_media.iloc[s].abs().mean()),
        })

    conteos, bordes = np.histogram(error * 100, bins=30)
    histograma = {"bordes_pct": [_r(b, 3) for b in bordes], "conteos": conteos.tolist()}

    peores = error.abs().sort_values(ascending=False).head(5).index
    peores_fallos = [{"fecha": d.strftime("%Y-%m-%d"), "real": _r(real[d], 4), "prediccion": _r(pred[d], 4),
                      "inferior": _r(inf[d], 4), "superior": _r(sup[d], 4), "dentro": bool(dentro[d])}
                     for d in sorted(peores)]

    return {"resumen": resumen, "serie": serie, "cobertura_movil": cobertura_movil,
            "por_volatilidad": por_volatilidad, "por_periodo": por_periodo,
            "histograma": histograma, "peores_fallos": peores_fallos}

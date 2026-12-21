"""Paso 4 del pipeline: métricas fuera de muestra.

| Métrica            | Qué responde                                                        |
|--------------------|---------------------------------------------------------------------|
| mae, rmse          | Error promedio del retorno pronosticado (en fracción; 0,04 = 4 %).  |
| r2                 | R2 clásico, contra la media del periodo de PRUEBA (como el notebook).|
|                    | Esa media usa datos futuros: no es un pronóstico posible.            |
| r2_oos             | Mejora del error cuadrático frente a pronosticar 0. > 0 = le gana.   |
| r2_vs_media        | Igual, frente a la media histórica de entrenamiento (modelo "media").|
| acierto_direccion  | % de veces que acierta si sube o baja.                               |
| ic_spearman        | Correlación de rangos entre pronóstico y real (señal ordinal).       |
| dm_p               | p-valor Diebold-Mariano contra el modelo "cero" (< 0,05 = mejora real)|
| dm_p_media         | Igual, contra el modelo "media".                                     |
| cobertura_XX       | % de reales dentro del intervalo XX %. Debe quedar CERCA de XX.      |
| calibracion_XX     | Veredicto de la cobertura: calibrado / demasiado ancho / angosto.    |
| ancho_XX           | Ancho promedio del intervalo: a igual cobertura, más angosto es mejor.|
"""

from __future__ import annotations

from statistics import NormalDist

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


def diebold_mariano(error_modelo: np.ndarray, error_base: np.ndarray, horizonte: int = 5) -> float:
    """p-valor (una cola) de que el modelo tiene menor error cuadrático que la base.

    Usa varianza Newey-West con ``horizonte - 1`` rezagos porque los retornos a 5 días se
    solapan y sus errores están autocorrelacionados.
    """
    d = np.asarray(error_modelo) ** 2 - np.asarray(error_base) ** 2
    n = len(d)
    if n < 10 or np.allclose(d, 0):
        return float("nan")
    dc = d - d.mean()
    var = dc @ dc / n
    for k in range(1, horizonte):
        var += 2 * (1 - k / horizonte) * (dc[k:] @ dc[:-k]) / n
    if var <= 0:
        return float("nan")
    t = d.mean() / np.sqrt(var / n)
    return float(NormalDist().cdf(t))


def r2_relativo(real, pred, pred_base) -> float:
    """1 - SSE(modelo) / SSE(base). > 0 = el modelo tiene menor error cuadrático que la base."""
    real, pred, pred_base = (np.asarray(v, dtype=float) for v in (real, pred, pred_base))
    return float(1 - np.sum((real - pred) ** 2) / np.sum((real - pred_base) ** 2))


def comparar_con_base(resultado: pd.DataFrame, base: pd.DataFrame, horizonte: int = 5) -> dict:
    """R2 relativo y p-valor Diebold-Mariano del modelo frente a otra predicción (p. ej. "media")."""
    real = resultado["real"].to_numpy()
    pred, pred_base = resultado["prediccion"].to_numpy(), base["prediccion"].to_numpy()
    return {"r2": r2_relativo(real, pred, pred_base),
            "dm_p": diebold_mariano(real - pred, real - pred_base, horizonte)}


def evaluar(resultado: pd.DataFrame, horizonte: int = 5) -> dict:
    real = resultado["real"].to_numpy()
    pred = resultado["prediccion"].to_numpy()
    constante = np.allclose(pred, pred[0])
    m = {
        "n": len(resultado),
        "mae": mean_absolute_error(real, pred),
        "rmse": float(np.sqrt(mean_squared_error(real, pred))),
        "r2": r2_score(real, pred),
        "r2_oos": 1 - np.sum((real - pred) ** 2) / np.sum(real**2),
        "acierto_direccion": float("nan") if np.allclose(pred, 0) else float(np.mean(np.sign(pred) == np.sign(real))),
        "ic_spearman": float("nan") if constante else float(pd.Series(pred).corr(pd.Series(real), method="spearman")),
        "dm_p": diebold_mariano(real - pred, real, horizonte),
    }
    for col in resultado.columns:
        if col.startswith("inf_"):
            etiqueta = col.removeprefix("inf_")
            inf, sup = resultado[col], resultado[f"sup_{etiqueta}"]
            m[f"cobertura_{etiqueta}"] = float(resultado["real"].between(inf, sup).mean())
            m[f"calibracion_{etiqueta}"] = veredicto_cobertura(m[f"cobertura_{etiqueta}"], int(etiqueta) / 100)
            m[f"ancho_{etiqueta}"] = float((sup - inf).mean())
    return m


TOLERANCIA_COBERTURA = 0.05


def veredicto_cobertura(cobertura: float, nivel: float, tolerancia: float = TOLERANCIA_COBERTURA) -> str:
    """El notebook aprobaba cualquier cobertura >= 60 %. Pasarse también es descalibración:
    un intervalo demasiado ancho dice poco. Aquí se exige quedar a ±tolerancia del nivel."""
    if abs(cobertura - nivel) <= tolerancia:
        return "calibrado"
    return "demasiado ancho" if cobertura > nivel else "demasiado angosto"

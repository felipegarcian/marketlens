"""Paso 3 del pipeline: validación Walk-Forward sin fuga de información.

Corrección respecto al notebook: el objetivo de la fila ``j`` es el retorno de ``j`` a
``j + h``; ese dato solo se conoce al cierre de ``j + h``. Al reentrenar en la fila ``i`` el
notebook usaba las filas ``[0, i)``, incluidas las últimas ``h - 1`` cuyo objetivo aún no
existía en ``i``. Aquí se entrena solo con ``[0, i - h + 1)`` (purga de ``h - 1`` filas).
"""

from __future__ import annotations

from statistics import NormalDist
from typing import Callable, Iterator

import numpy as np
import pandas as pd


def particiones(n: int, inicio: float | int = 0.7, paso: int = 20, horizonte: int = 5,
                ventana: int | None = None) -> Iterator[tuple[int, int, int, int]]:
    """Genera ``(ini_train, fin_train, ini_test, fin_test)`` con fines exclusivos.

    * ``inicio``: fracción (``< 1``) o número de filas para el primer entrenamiento.
    * ``paso``: cada cuántas filas se reentrena.
    * ``ventana``: si se da, ventana móvil de entrenamiento; si no, expansiva.
    """
    primera = int(n * inicio) if inicio < 1 else int(inicio)
    for i in range(primera, n, paso):
        fin_train = i - horizonte + 1
        ini_train = 0 if ventana is None else max(0, fin_train - ventana)
        yield ini_train, fin_train, i, min(i + paso, n)


def desplazamientos(nivel: float, metodo: str, residuos_train: np.ndarray,
                    residuos_oos: np.ndarray, min_residuos: int = 60) -> tuple[float, float]:
    """Límites (inferior, superior) del intervalo, como desplazamiento sobre la predicción.

    * ``normal``: réplica del notebook, ``± z * std(residuos de entrenamiento)``. Supone
      residuos normales; los residuos dentro de muestra suelen subestimar o sobrestimar el
      error real.
    * ``empirico``: cuantiles de los residuos *fuera de muestra* ya observados (intervalo
      conforme). Captura colas anchas y asimetría. Si aún hay pocos, usa los de entrenamiento.
    """
    if metodo == "normal":
        z = NormalDist().inv_cdf(0.5 + nivel / 2)
        s = float(np.std(residuos_train))
        return -z * s, z * s
    if metodo == "empirico":
        base = residuos_oos if len(residuos_oos) >= min_residuos else residuos_train
        a = (1 - nivel) / 2
        return float(np.quantile(base, a)), float(np.quantile(base, 1 - a))
    raise ValueError(f"Método de intervalo desconocido: {metodo}")


def walk_forward(X: pd.DataFrame, y: pd.Series, fabrica: Callable, *, inicio=0.7, paso=20,
                 horizonte=5, niveles=(0.65, 0.90), metodo_intervalo="empirico",
                 ventana: int | None = None) -> pd.DataFrame:
    """Backtest Walk-Forward. Devuelve una fila por día de prueba con real, predicción e intervalos."""
    n = len(X)
    yv = y.to_numpy()
    prediccion = np.full(n, np.nan)
    residuo = np.full(n, np.nan)
    limites = {nv: (np.full(n, np.nan), np.full(n, np.nan)) for nv in niveles}
    primera = None

    for a, b, i, j in particiones(n, inicio, paso, horizonte, ventana):
        primera = i if primera is None else primera
        modelo = fabrica()
        modelo.fit(X.iloc[a:b], y.iloc[a:b])
        p = modelo.predict(X.iloc[i:j])
        res_train = yv[a:b] - modelo.predict(X.iloc[a:b])
        # Residuos fuera de muestra cuyo objetivo ya se conocía al cierre de i.
        conocidos = residuo[: max(0, i - horizonte + 1)]
        conocidos = conocidos[~np.isnan(conocidos)]
        for nv in niveles:
            d_inf, d_sup = desplazamientos(nv, metodo_intervalo, res_train, conocidos)
            limites[nv][0][i:j] = p + d_inf
            limites[nv][1][i:j] = p + d_sup
        prediccion[i:j] = p
        residuo[i:j] = yv[i:j] - p

    if primera is None:
        raise ValueError("No hay suficientes filas para el Walk-Forward.")
    resultado = pd.DataFrame({"real": yv, "prediccion": prediccion}, index=X.index)
    for nv in niveles:
        etiqueta = int(round(nv * 100))
        resultado[f"inf_{etiqueta}"] = limites[nv][0]
        resultado[f"sup_{etiqueta}"] = limites[nv][1]
    return resultado.iloc[primera:]

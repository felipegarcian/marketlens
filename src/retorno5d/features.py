"""Paso 2 del pipeline: variable objetivo y variables predictoras.

Regla de oro: cada variable de la fila ``t`` usa solo información conocida al cierre de ``t``.
La única columna que mira al futuro es ``objetivo`` (retorno de ``t`` a ``t + horizonte``).
"""

from __future__ import annotations

import pandas as pd

from . import config
from .datos import limpiar

TODAS_LAS_FEATURES = sorted({f for lista in config.CONJUNTOS_FEATURES.values() for f in lista})


def _ret(serie: pd.Series, dias: int) -> pd.Series:
    return serie.pct_change(dias, fill_method=None)


def construir_dataset(crudo: pd.DataFrame, activo: str = "ecopetrol",
                      horizonte: int = config.HORIZONTE,
                      rezago_fred: int = config.REZAGO_FRED) -> pd.DataFrame:
    """Devuelve una tabla con ``precio``, todas las features y ``objetivo``.

    * Calendario: los días en que negocia el activo (NYSE para los ADR). El notebook usaba
      la unión de calendarios y rellenaba, lo que crea días sin negociación con retorno 0.
    * Las variables externas se rellenan con su último valor conocido (``ffill``).
    * Las últimas ``horizonte`` filas quedan con ``objetivo`` vacío: son las que se pronostican.
    """
    if activo not in config.ACTIVOS:
        raise ValueError(f"Activo desconocido: {activo}. Opciones: {list(config.ACTIVOS)}")
    columna = config.ACTIVOS[activo]

    datos = limpiar(crudo).sort_index()
    negocia = datos[columna].notna()
    datos = datos.ffill()[negocia].copy()
    datos[config.SERIES_FRED] = datos[config.SERIES_FRED].shift(rezago_fred)

    precio = datos[columna]
    tabla = pd.DataFrame(index=datos.index)
    tabla["precio"] = precio
    tabla["ret_activo_5d"] = _ret(precio, 5)
    tabla["ret_activo_20d"] = _ret(precio, 20)
    tabla["vol_activo_20d"] = _ret(precio, 1).rolling(20).std()
    tabla["ret_wti_5d"] = _ret(datos["WTI_Crude"], 5)
    tabla["ret_usdcop_5d"] = _ret(datos["USD_COP"], 5)
    tabla["ret_sp500_5d"] = _ret(datos["SP500_Close"], 5)
    tabla["curva_10y_2y"] = datos["T10Y2Y"]
    tabla["var_dgs10_5d"] = datos["DGS10"].diff(5)
    tabla["objetivo"] = precio.shift(-horizonte) / precio - 1

    return tabla.dropna(subset=TODAS_LAS_FEATURES)


def separar(tabla: pd.DataFrame, features: list[str]):
    """Filas con objetivo conocido (para entrenar/validar) y la última fila (para pronosticar)."""
    conocidas = tabla.dropna(subset=["objetivo"])
    return conocidas[features], conocidas["objetivo"], tabla[features].iloc[[-1]]

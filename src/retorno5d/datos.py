"""Paso 1 del pipeline: descarga, respaldo local y limpieza de los datos crudos."""

from __future__ import annotations

from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from . import config

URL_FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={serie}&cosd={inicio}"


def renombrar_yahoo(precios: pd.DataFrame) -> pd.DataFrame:
    """Selecciona y renombra las columnas de Yahoo por nombre de ticker.

    yfinance ordena las columnas alfabéticamente; asignar una lista de nombres por
    posición (``df.columns = [...]``) mezcla los activos. Aquí se indexa por ticker.
    """
    faltan = [t for t in config.TICKERS_YAHOO if t not in precios.columns]
    if faltan:
        raise ValueError(f"Yahoo no devolvió estos tickers: {faltan}")
    return precios[list(config.TICKERS_YAHOO)].rename(columns=config.TICKERS_YAHOO)


def validar_columnas(crudo: pd.DataFrame) -> pd.DataFrame:
    """Comprueba que cada serie de precios tenga una mediana plausible para lo que dice ser.

    El renombrado por ticker evita el cruce al descargar, pero un CSV viejo (el notebook
    original guarda el mismo ``dataset_financiero_unificado.csv`` con las columnas cruzadas)
    se leería sin error. Esta verificación falla en voz alta en ese caso.
    """
    fuera = {}
    for columna, (minimo, maximo) in config.RANGOS_PLAUSIBLES.items():
        if columna not in crudo:
            continue
        mediana = float(crudo[columna].median())
        if not minimo <= mediana <= maximo:
            fuera[columna] = round(mediana, 2)
    if fuera:
        raise ValueError(
            f"Columnas con valores implausibles (mediana): {fuera}. Probablemente están cruzadas "
            "(renombradas por posición). Regenere el archivo con datos.descargar()."
        )
    return crudo


def descargar_yahoo(inicio: str, fin: str | None = None, reintentos: int = 3) -> pd.DataFrame:
    """Descarga los cierres ajustados. Reintenta, uno por uno, los tickers que lleguen vacíos
    (yfinance a veces falla de forma silenciosa, p. ej. 'database is locked')."""
    import yfinance as yf

    def bajar(tickers):
        d = yf.download(tickers, start=inicio, end=fin, auto_adjust=True, progress=False, threads=False)
        return d["Close"] if isinstance(d.columns, pd.MultiIndex) else d[["Close"]].set_axis(tickers, axis=1)

    precios = bajar(list(config.TICKERS_YAHOO))
    for _ in range(reintentos):
        vacios = [t for t in config.TICKERS_YAHOO if t not in precios or precios[t].isna().all()]
        if not vacios:
            break
        for t in vacios:
            nuevo = bajar([t])
            precios = precios.drop(columns=t, errors="ignore").join(nuevo, how="outer")
    vacios = [t for t in config.TICKERS_YAHOO if t not in precios or precios[t].isna().all()]
    if vacios:
        raise RuntimeError(f"Yahoo no entregó datos para {vacios}. Intente de nuevo más tarde.")
    return renombrar_yahoo(precios)


def descargar_fred(series: list[str], inicio: str) -> pd.DataFrame:
    """Descarga series de FRED desde su CSV público (sin pandas_datareader)."""
    tablas = []
    for serie in series:
        tabla = pd.read_csv(
            URL_FRED.format(serie=serie, inicio=inicio), index_col=0, parse_dates=True, na_values="."
        )
        tabla.columns = [serie]
        tablas.append(tabla)
    return pd.concat(tablas, axis=1)


def descargar(inicio: str = config.FECHA_INICIO, fin: str | None = None,
              ruta: Path = config.DATOS_CRUDOS) -> pd.DataFrame:
    """Descarga Yahoo + FRED, une por fecha (calendario unión) y guarda el respaldo CSV."""
    fin = fin or date.today().isoformat()
    yahoo = descargar_yahoo(inicio, fin)
    fred = descargar_fred(config.SERIES_FRED, inicio)
    crudo = yahoo.join(fred, how="outer").sort_index()
    crudo = crudo.loc[inicio:fin]
    crudo.index.name = "Date"
    validar_columnas(crudo)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    crudo.to_csv(ruta)
    return crudo


def cargar(ruta: Path = config.DATOS_CRUDOS, descargar_si_falta: bool = True) -> pd.DataFrame:
    """Lee el respaldo local; si no existe, lo descarga."""
    if not Path(ruta).exists():
        if not descargar_si_falta:
            raise FileNotFoundError(f"No existe {ruta}. Ejecute la descarga primero.")
        return descargar(ruta=ruta)
    return validar_columnas(pd.read_csv(ruta, index_col=0, parse_dates=True))


def limpiar(crudo: pd.DataFrame, umbral_salto_fx: float = 0.08) -> pd.DataFrame:
    """Corrige problemas conocidos de las fuentes, sin mirar al futuro.

    * WTI: el 20-abr-2020 el futuro cerró negativo; un precio <= 0 vuelve absurdos los
      retornos porcentuales. Se marca como faltante (luego se rellena con el último dato).
    * USD/COP de Yahoo (``COP=X``) trae saltos espurios de un día. Un movimiento diario
      mayor a ``umbral_salto_fx`` que se revierte al día siguiente se marca como faltante.
    """
    datos = crudo.copy()
    if "WTI_Crude" in datos:
        datos.loc[datos["WTI_Crude"] <= 0, "WTI_Crude"] = np.nan
    if "USD_COP" in datos:
        fx = datos["USD_COP"].dropna()
        cambio = np.log(fx).diff()
        espurio = (cambio.abs() > umbral_salto_fx) & (cambio.shift(-1).abs() > umbral_salto_fx) & (
            np.sign(cambio) != np.sign(cambio.shift(-1))
        )
        datos.loc[espurio[espurio].index, "USD_COP"] = np.nan
    return datos


def resumen_calidad(crudo: pd.DataFrame) -> pd.DataFrame:
    """Nulos por columna y rango de fechas con dato, para el diagnóstico de calidad."""
    return pd.DataFrame({
        "nulos": crudo.isna().sum(),
        "pct_nulos": (crudo.isna().mean() * 100).round(2),
        "primera_fecha": crudo.apply(lambda s: s.first_valid_index()),
        "ultima_fecha": crudo.apply(lambda s: s.last_valid_index()),
    })

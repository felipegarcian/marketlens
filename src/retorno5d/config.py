"""Configuración central del proyecto: rutas, fuentes de datos, activos y variables."""

from pathlib import Path

# --- Rutas -------------------------------------------------------------------
RAIZ = Path(__file__).resolve().parents[2]
CARPETA_DATOS = RAIZ / "data"
DATOS_CRUDOS = CARPETA_DATOS / "raw" / "dataset_financiero_unificado.csv"
CARPETA_REPORTES = RAIZ / "reportes" / "experimentos"
CARPETA_MODELOS_API = RAIZ / "api" / "modelos"

# --- Fuentes -----------------------------------------------------------------
FECHA_INICIO = "2018-01-01"

# Yahoo Finance: ticker -> nombre de columna.
# IMPORTANTE: se renombra por NOMBRE de ticker, nunca por posición. yfinance devuelve
# las columnas en orden alfabético (CIB, CL=F, COP=X, EC, ^GSPC), no en el orden pedido.
TICKERS_YAHOO = {
    "EC": "Ecopetrol_EC",
    "CIB": "Bancolombia_CIB",
    "COP=X": "USD_COP",
    "CL=F": "WTI_Crude",
    "^GSPC": "SP500_Close",
}

# Rango plausible de la MEDIANA de cada serie (2018 en adelante). Si una columna cae fuera,
# casi seguro quedó cruzada con otra (p. ej. un CSV generado por el notebook original, que
# usa el mismo nombre de archivo): "USD_COP" con mediana ~70 es el WTI, "Bancolombia_CIB"
# con mediana ~3.800 es el dólar.
RANGOS_PLAUSIBLES = {
    "Ecopetrol_EC": (2, 40),
    "Bancolombia_CIB": (5, 200),
    "USD_COP": (2000, 7000),
    "WTI_Crude": (15, 200),
    "SP500_Close": (1500, 15000),
}

# FRED: tasas del Tesoro de EE. UU.
SERIES_FRED = ["DGS10", "T10Y2Y"]
# FRED publica el dato del día t al día hábil siguiente: se rezaga 1 día para no usar
# información que todavía no existía al cierre del mercado.
REZAGO_FRED = 1

# --- Problema ----------------------------------------------------------------
HORIZONTE = 5  # días hábiles hacia adelante

# Nombre corto del activo (el que usan la API y el sitio) -> columna de precio.
ACTIVOS = {
    "ecopetrol": "Ecopetrol_EC",
    "bancolombia": "Bancolombia_CIB",
}

# Conjuntos de variables predictoras disponibles para los experimentos.
CONJUNTOS_FEATURES = {
    # Las cinco variables del notebook original (con las columnas ya corregidas).
    "notebook": [
        "ret_activo_5d",
        "vol_activo_20d",
        "ret_wti_5d",
        "ret_usdcop_5d",
        "curva_10y_2y",
    ],
    # Notebook + mercado global, tasas y momentum de más largo plazo.
    "ampliado": [
        "ret_activo_5d",
        "ret_activo_20d",
        "vol_activo_20d",
        "ret_wti_5d",
        "ret_usdcop_5d",
        "ret_sp500_5d",
        "curva_10y_2y",
        "var_dgs10_5d",
    ],
}

NOMBRES_VARIABLES = {
    "ret_activo_5d": "Retorno de la acción en los últimos 5 días",
    "ret_activo_20d": "Retorno de la acción en los últimos 20 días",
    "vol_activo_20d": "Volatilidad diaria de la acción (20 días)",
    "ret_wti_5d": "Variación del petróleo WTI (5 días)",
    "ret_usdcop_5d": "Variación del dólar USD/COP (5 días)",
    "ret_sp500_5d": "Variación del S&P 500 (5 días)",
    "curva_10y_2y": "Pendiente de la curva de tasas de EE. UU. (10 años - 2 años)",
    "var_dgs10_5d": "Cambio de la tasa a 10 años de EE. UU. (5 días)",
}

NIVELES_INTERVALO = (0.65, 0.90)
# Nivel que publica MarketLens: en el backtest es el mejor calibrado (cubre ~87-88 % vs. 90 %).
NIVEL_PUBLICADO = 0.90
PASO_REENTRENO = 20
SEMILLA = 42

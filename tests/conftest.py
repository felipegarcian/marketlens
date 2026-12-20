import numpy as np
import pandas as pd
import pytest


@pytest.fixture
def crudo_sintetico() -> pd.DataFrame:
    """Datos crudos falsos con la misma forma que el CSV descargado (calendario unión)."""
    rng = np.random.default_rng(0)
    fechas = pd.bdate_range("2019-01-01", periods=700)
    n = len(fechas)

    def paseo(inicio, vol):
        return inicio * np.exp(np.cumsum(rng.normal(0, vol, n)))

    crudo = pd.DataFrame({
        "Ecopetrol_EC": paseo(10, 0.02),
        "Bancolombia_CIB": paseo(30, 0.02),
        "USD_COP": paseo(3800, 0.006),
        "WTI_Crude": paseo(60, 0.025),
        "SP500_Close": paseo(3000, 0.01),
        "DGS10": 2 + np.cumsum(rng.normal(0, 0.02, n)),
        "T10Y2Y": 0.3 + np.cumsum(rng.normal(0, 0.01, n)),
    }, index=fechas)
    # Festivos de EE. UU.: el ADR no negocia, el USD/COP sí.
    festivos = fechas[::50]
    crudo.loc[festivos, ["Ecopetrol_EC", "Bancolombia_CIB", "SP500_Close", "WTI_Crude"]] = np.nan
    return crudo

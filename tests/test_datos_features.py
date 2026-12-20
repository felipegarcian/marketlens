import numpy as np
import pandas as pd
import pytest

from retorno5d import config, datos, features


def test_renombra_por_ticker_y_no_por_posicion():
    # yfinance entrega las columnas en orden alfabético: CIB, CL=F, COP=X, EC, ^GSPC.
    precios = pd.DataFrame(
        [[20.0, 70.0, 4000.0, 9.0, 5000.0]], columns=["CIB", "CL=F", "COP=X", "EC", "^GSPC"]
    )
    r = datos.renombrar_yahoo(precios)
    assert r.loc[0, "Bancolombia_CIB"] == 20.0
    assert r.loc[0, "WTI_Crude"] == 70.0
    assert r.loc[0, "USD_COP"] == 4000.0
    assert r.loc[0, "Ecopetrol_EC"] == 9.0
    assert r.loc[0, "SP500_Close"] == 5000.0


def test_renombrar_falla_si_falta_un_ticker():
    with pytest.raises(ValueError):
        datos.renombrar_yahoo(pd.DataFrame(columns=["CIB", "EC"]))


def test_limpiar_quita_wti_negativo():
    crudo = pd.DataFrame({"WTI_Crude": [20.0, -37.6, 10.0]})
    assert datos.limpiar(crudo)["WTI_Crude"].isna().tolist() == [False, True, False]


def test_objetivo_es_retorno_futuro(crudo_sintetico):
    tabla = features.construir_dataset(crudo_sintetico, "ecopetrol", horizonte=5)
    p = tabla["precio"]
    esperado = p.shift(-5) / p - 1
    pd.testing.assert_series_equal(tabla["objetivo"], esperado, check_names=False)
    assert tabla["objetivo"].iloc[-5:].isna().all()


def test_calendario_es_el_del_activo(crudo_sintetico):
    tabla = features.construir_dataset(crudo_sintetico, "ecopetrol")
    dias_sin_negociar = crudo_sintetico.index[crudo_sintetico["Ecopetrol_EC"].isna()]
    assert not tabla.index.isin(dias_sin_negociar).any()


def test_features_no_miran_al_futuro(crudo_sintetico):
    corte = crudo_sintetico.index[400]
    original = features.construir_dataset(crudo_sintetico, "ecopetrol")
    alterado = crudo_sintetico.copy()
    alterado.loc[alterado.index > corte] *= 3.0  # cambiar todo el futuro
    modificado = features.construir_dataset(alterado, "ecopetrol")
    cols = features.TODAS_LAS_FEATURES
    pd.testing.assert_frame_equal(original.loc[:corte, cols], modificado.loc[:corte, cols])


def test_fred_rezagado_un_dia(crudo_sintetico):
    tabla = features.construir_dataset(crudo_sintetico, "ecopetrol", rezago_fred=1)
    fecha = tabla.index[100]
    calendario = crudo_sintetico.index[crudo_sintetico["Ecopetrol_EC"].notna()]
    anterior = calendario[calendario.get_loc(fecha) - 1]
    assert tabla.loc[fecha, "curva_10y_2y"] == pytest.approx(crudo_sintetico.loc[anterior, "T10Y2Y"])


def test_separar_deja_ultima_fila_para_pronostico(crudo_sintetico):
    tabla = features.construir_dataset(crudo_sintetico, "ecopetrol")
    X, y, ultimo = features.separar(tabla, config.CONJUNTOS_FEATURES["notebook"])
    assert y.notna().all()
    assert ultimo.index[0] == tabla.index[-1]
    assert ultimo.index[0] > X.index[-1]

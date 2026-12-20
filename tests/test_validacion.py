import numpy as np
import pandas as pd
import pytest

from retorno5d import metricas, modelos, validacion


@pytest.mark.parametrize("horizonte", [1, 5, 20])
def test_particiones_sin_fuga(horizonte):
    """Toda fila de entrenamiento j debe tener su objetivo conocido al inicio del bloque i."""
    for a, b, i, j in validacion.particiones(500, 0.7, 20, horizonte):
        ultima_fila_train = b - 1
        assert ultima_fila_train + horizonte <= i
        assert a < b <= i < j <= 500


def test_ventana_movil_limita_entrenamiento():
    for a, b, *_ in validacion.particiones(1000, 0.5, 50, 5, ventana=200):
        assert b - a <= 200


def _datos(n=400, seed=1):
    rng = np.random.default_rng(seed)
    X = pd.DataFrame(rng.normal(size=(n, 3)), columns=list("abc"),
                     index=pd.bdate_range("2020-01-01", periods=n))
    y = pd.Series(0.5 * X["a"] + rng.normal(0, 1, n), index=X.index)
    return X, y


def test_walk_forward_estructura_y_cobertura():
    X, y = _datos(1500)
    res = validacion.walk_forward(X, y, lambda: modelos.crear("ridge"), niveles=(0.65, 0.9))
    assert list(res.columns) == ["real", "prediccion", "inf_65", "sup_65", "inf_90", "sup_90"]
    assert res["prediccion"].notna().all()
    m = metricas.evaluar(res)
    # Con ruido normal estable, los intervalos empíricos deben quedar cerca del nivel.
    assert abs(m["cobertura_65"] - 0.65) < 0.07
    assert abs(m["cobertura_90"] - 0.90) < 0.05
    assert m["r2_oos"] > 0  # hay señal real en "a"


def test_intervalo_normal_replica_notebook():
    inf, sup = validacion.desplazamientos(0.65, "normal", np.array([-1.0, 1.0]), np.array([]))
    assert sup == pytest.approx(0.9346, abs=1e-3)  # z del 65 % (el notebook usaba 0,93)
    assert inf == -sup


def test_diebold_mariano_detecta_mejora():
    rng = np.random.default_rng(3)
    base = rng.normal(0, 1, 800)
    mejor = base * 0.7
    assert metricas.diebold_mariano(mejor, base) < 0.01
    assert metricas.diebold_mariano(base, mejor) > 0.99


def test_veredicto_cobertura():
    assert metricas.veredicto_cobertura(0.76, 0.65) == "demasiado ancho"
    assert metricas.veredicto_cobertura(0.66, 0.65) == "calibrado"
    assert metricas.veredicto_cobertura(0.55, 0.65) == "demasiado angosto"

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


@pytest.mark.parametrize("horizonte", [1, 5])
def test_walk_forward_no_entrena_con_objetivos_futuros(horizonte):
    """Revisa lo que realmente recibe ``fit``: ninguna fila cuyo objetivo se conozca
    después del inicio del bloque de prueba (fila j con j + h > i)."""
    X, y = _datos(600)
    posicion = {fecha: k for k, fecha in enumerate(X.index)}
    llamadas = []

    class Espia(modelos.PredictorConstante):
        def fit(self, X_, y_):
            llamadas.append({"train": [posicion[f] for f in X_.index]})
            return super().fit(X_, y_)

        def predict(self, X_):
            if "test" not in llamadas[-1]:
                llamadas[-1]["test"] = posicion[X_.index[0]]
            return super().predict(X_)

    validacion.walk_forward(X, y, lambda: Espia("media"), horizonte=horizonte, niveles=(0.9,))
    assert llamadas
    for llamada in llamadas:
        assert max(llamada["train"]) + horizonte <= llamada["test"]


def test_r2_relativo_frente_a_la_media():
    real = np.array([1.0, -1.0, 2.0, -2.0])
    media = np.full(4, 0.5)
    assert metricas.r2_relativo(real, media, media) == pytest.approx(0.0)
    assert metricas.r2_relativo(real, real, media) == pytest.approx(1.0)
    assert metricas.r2_relativo(real, -real, media) < 0


def test_evaluar_incluye_veredicto_de_cobertura():
    X, y = _datos(1500)
    m = metricas.evaluar(validacion.walk_forward(X, y, lambda: modelos.crear("ridge")))
    for nivel in ("65", "90"):
        assert m[f"calibracion_{nivel}"] == metricas.veredicto_cobertura(m[f"cobertura_{nivel}"], int(nivel) / 100)

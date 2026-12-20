"""Catálogo de modelos. Cada entrada es una función que crea un modelo nuevo sin entrenar.

Los modelos ingenuos (``cero`` y ``media``) son la vara de medir: si un modelo no les gana
fuera de muestra, no hay oportunidad predictiva y no se justifica publicarlo.
"""

from __future__ import annotations

import numpy as np
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .config import SEMILLA


class PredictorConstante(RegressorMixin, BaseEstimator):
    """Predice siempre 0 (``estrategia='cero'``) o el promedio de entrenamiento (``'media'``)."""

    def __init__(self, estrategia: str = "cero"):
        self.estrategia = estrategia

    def fit(self, X, y):
        self.valor_ = 0.0 if self.estrategia == "cero" else float(np.mean(y))
        self.n_features_in_ = np.shape(X)[1]
        return self

    def predict(self, X):
        return np.full(len(X), self.valor_)


MODELOS = {
    # Referencias ingenuas
    "cero": lambda: PredictorConstante("cero"),
    "media": lambda: PredictorConstante("media"),
    # Réplicas del notebook (para comparar con lo ya reportado)
    "ridge_notebook": lambda: Ridge(alpha=1.0),
    "rf_notebook": lambda: RandomForestRegressor(
        n_estimators=100, max_depth=5, random_state=SEMILLA, n_jobs=-1
    ),
    # Versiones ajustadas. Sin estandarizar, Ridge(alpha=1) con variables del orden de 0,01
    # encoge casi todos los coeficientes a 0 y termina prediciendo ~la media.
    "ridge": lambda: make_pipeline(StandardScaler(), Ridge(alpha=50.0)),
    "random_forest": lambda: RandomForestRegressor(
        n_estimators=300, max_depth=4, min_samples_leaf=50, max_features=0.5,
        random_state=SEMILLA, n_jobs=-1,
    ),
}

REFERENCIAS = ("cero", "media")


def crear(nombre: str):
    if nombre not in MODELOS:
        raise ValueError(f"Modelo desconocido: {nombre}. Opciones: {list(MODELOS)}")
    return MODELOS[nombre]()

"""Corre un experimento: compara modelos con Walk-Forward y guarda el resultado en la bitácora.

Ejemplos (desde la raíz del proyecto, con el entorno activado):

    python -m retorno5d.experimentos
    python -m retorno5d.experimentos --activo bancolombia --features ampliado
    python -m retorno5d.experimentos --horizonte 1 --intervalo normal
    python -m retorno5d.experimentos --descargar      # refresca los datos antes de correr
"""

from __future__ import annotations

import argparse
from datetime import datetime
from pathlib import Path

import pandas as pd

from . import config, datos, features, metricas, modelos, validacion


def correr(activo: str = "ecopetrol", conjunto: str = "notebook", nombres_modelos=None,
           horizonte: int = config.HORIZONTE, inicio: float = 0.7, paso: int = 20,
           metodo_intervalo: str = "empirico", niveles=config.NIVELES_INTERVALO,
           ventana: int | None = None, crudo: pd.DataFrame | None = None):
    """Devuelve (tabla de métricas por modelo, dict modelo -> DataFrame de predicciones)."""
    nombres_modelos = list(nombres_modelos or modelos.MODELOS)
    crudo = datos.cargar() if crudo is None else crudo
    tabla = features.construir_dataset(crudo, activo, horizonte)
    X, y, _ = features.separar(tabla, config.CONJUNTOS_FEATURES[conjunto])

    filas, predicciones = [], {}
    for nombre in nombres_modelos:
        res = validacion.walk_forward(
            X, y, lambda: modelos.crear(nombre), inicio=inicio, paso=paso, horizonte=horizonte,
            niveles=niveles, metodo_intervalo=metodo_intervalo, ventana=ventana,
        )
        predicciones[nombre] = res
        filas.append({"modelo": nombre, **metricas.evaluar(res, horizonte)})

    resumen = pd.DataFrame(filas).set_index("modelo")
    if "media" in predicciones:
        # Segunda vara: la media histórica captura la tendencia (drift); un modelo con señal
        # macro real debe ganarle también a ella, no solo a "cero". Es la comparación que el
        # R2 negativo del notebook ya insinuaba y que nunca se hizo de forma explícita.
        frente_media = {nombre: metricas.comparar_con_base(res, predicciones["media"], horizonte)
                        for nombre, res in predicciones.items() if nombre != "media"}
        resumen["r2_vs_media"] = [frente_media.get(n, {}).get("r2", 0.0) for n in resumen.index]
        resumen["dm_p_media"] = [frente_media.get(n, {}).get("dm_p", float("nan")) for n in resumen.index]
    resumen.attrs.update(
        activo=activo, features=conjunto, horizonte=horizonte, inicio=inicio, paso=paso,
        intervalo=metodo_intervalo, ventana=ventana or "expansiva",
        desde=str(X.index[0].date()), hasta=str(X.index[-1].date()),
        prueba_desde=str(next(iter(predicciones.values())).index[0].date()),
    )
    return resumen, predicciones


def imprimir(resumen: pd.DataFrame) -> None:
    a = resumen.attrs
    print(f"\nActivo: {a['activo']} | features: {a['features']} | horizonte: {a['horizonte']}d | "
          f"intervalo: {a['intervalo']} | ventana: {a['ventana']}")
    print(f"Datos: {a['desde']} a {a['hasta']} | prueba fuera de muestra desde {a['prueba_desde']}\n")
    vista = resumen.copy()
    for col in vista.columns:
        if col in ("mae", "rmse") or col.startswith(("cobertura_", "ancho_")) or col == "acierto_direccion":
            vista[col] = (vista[col] * 100).map(lambda v: f"{v:.2f}%" if pd.notna(v) else "-")
        elif col in ("r2", "r2_oos", "r2_vs_media", "ic_spearman", "dm_p", "dm_p_media"):
            vista[col] = vista[col].map(lambda v: f"{v:.4f}" if pd.notna(v) else "-")
    with pd.option_context("display.width", 200, "display.max_columns", 30):
        print(vista)

    candidatos = resumen.drop(index=[m for m in modelos.REFERENCIAS if m in resumen.index])
    if not candidatos.empty:
        mejor = candidatos["rmse"].idxmin()
        fila = resumen.loc[mejor]
        print(f"\nMejor candidato por RMSE: {mejor}")
        print(f"  R2 fuera de muestra vs. pronosticar 0: {fila['r2_oos']:+.4f} "
              f"({'le gana' if fila['r2_oos'] > 0 else 'NO le gana'} a la referencia ingenua)")
        print(f"  p-valor Diebold-Mariano vs. cero: {fila['dm_p']:.3f} "
              f"({'mejora significativa' if fila['dm_p'] < 0.05 else 'mejora NO significativa'})")
        if "r2_vs_media" in fila:
            print(f"  R2 fuera de muestra vs. media histórica: {fila['r2_vs_media']:+.4f} "
                  f"({'le gana' if fila['r2_vs_media'] > 0 else 'NO le gana'} a la referencia ingenua)")
        if "dm_p_media" in fila:
            print(f"  p-valor Diebold-Mariano vs. media: {fila['dm_p_media']:.3f} "
                  f"({'mejora significativa' if fila['dm_p_media'] < 0.05 else 'mejora NO significativa'})")
        for col in [c for c in resumen.columns if c.startswith("cobertura_")]:
            nivel = int(col.removeprefix("cobertura_")) / 100
            print(f"  Cobertura {int(nivel*100)}%: {fila[col]*100:.1f}% -> "
                  f"{metricas.veredicto_cobertura(fila[col], nivel)}")


def guardar(resumen: pd.DataFrame, predicciones: dict, carpeta: Path = config.CARPETA_REPORTES) -> Path:
    """Agrega las métricas a ``resultados.csv`` (bitácora) y guarda predicciones y gráfico."""
    sello = datetime.now().strftime("%Y%m%d_%H%M%S")
    a = resumen.attrs
    corrida = carpeta / f"{sello}_{a['activo']}_{a['features']}_h{a['horizonte']}_{a['intervalo']}"
    corrida.mkdir(parents=True, exist_ok=True)

    filas = resumen.reset_index()
    for clave in reversed(("activo", "features", "horizonte", "intervalo", "ventana", "paso", "prueba_desde", "hasta")):
        filas.insert(0, clave, a[clave])
    filas.insert(0, "corrida", corrida.name)
    bitacora = carpeta / "resultados.csv"
    if bitacora.exists():
        # Se reescribe completa para que una métrica nueva no desalinee las columnas viejas.
        filas = pd.concat([pd.read_csv(bitacora), filas], ignore_index=True)
    filas.to_csv(bitacora, index=False)

    for nombre, res in predicciones.items():
        res.to_csv(corrida / f"predicciones_{nombre}.csv")
    _graficar(resumen, predicciones, corrida / "backtest.png")
    return corrida


def _graficar(resumen, predicciones, ruta: Path) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    candidatos = [m for m in resumen.index if m not in modelos.REFERENCIAS] or list(resumen.index)
    mejor = resumen.loc[candidatos, "rmse"].idxmin()
    res = predicciones[mejor]
    etiqueta = min(int(c.removeprefix("inf_")) for c in res.columns if c.startswith("inf_"))
    fig, ax = plt.subplots(figsize=(14, 5))
    ax.plot(res.index, res["real"] * 100, color="#8a8a8a", lw=0.8, label="Retorno real")
    ax.plot(res.index, res["prediccion"] * 100, color="#2f4bff", lw=1.4, label=f"Pronóstico ({mejor})")
    ax.fill_between(res.index, res[f"inf_{etiqueta}"] * 100, res[f"sup_{etiqueta}"] * 100,
                    color="#2f4bff", alpha=0.15,
                    label=f"Intervalo {etiqueta}% (cobertura {resumen.loc[mejor, f'cobertura_{etiqueta}']*100:.1f}%)")
    ax.axhline(0, color="black", lw=0.6)
    ax.set_ylabel(f"Retorno a {resumen.attrs['horizonte']} días (%)")
    ax.set_title(f"Walk-Forward fuera de muestra: {resumen.attrs['activo']}")
    ax.legend(loc="upper left")
    fig.tight_layout()
    fig.savefig(ruta, dpi=120)
    plt.close(fig)


def main(argv=None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--activo", default="ecopetrol", choices=list(config.ACTIVOS))
    p.add_argument("--features", default="notebook", choices=list(config.CONJUNTOS_FEATURES))
    p.add_argument("--modelos", nargs="+", default=list(modelos.MODELOS), choices=list(modelos.MODELOS))
    p.add_argument("--horizonte", type=int, default=config.HORIZONTE)
    p.add_argument("--inicio", type=float, default=0.7, help="Fracción inicial de entrenamiento")
    p.add_argument("--paso", type=int, default=20, help="Reentrenar cada N días")
    p.add_argument("--ventana", type=int, default=None, help="Ventana móvil (días); por defecto expansiva")
    p.add_argument("--intervalo", default="empirico", choices=["empirico", "normal"])
    p.add_argument("--descargar", action="store_true", help="Descargar datos frescos antes de correr")
    p.add_argument("--no-guardar", action="store_true", help="No escribir en la bitácora")
    args = p.parse_args(argv)

    crudo = datos.descargar() if args.descargar else datos.cargar()
    resumen, predicciones = correr(
        args.activo, args.features, args.modelos, args.horizonte, args.inicio, args.paso,
        args.intervalo, ventana=args.ventana, crudo=crudo,
    )
    imprimir(resumen)
    if not args.no_guardar:
        print(f"\nGuardado en: {guardar(resumen, predicciones)}")


if __name__ == "__main__":
    main()

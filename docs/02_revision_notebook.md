# Revisión del notebook `exploracion_datos_retorno_5d`

Revisión técnica del notebook original, guardado sin cambios en
[`notebooks/01_exploracion_datos_retorno_5d_ORIGINAL.ipynb`](../notebooks/01_exploracion_datos_retorno_5d_ORIGINAL.ipynb).
Cada hallazgo indica cómo lo resuelve el proyecto.

## Resumen

| # | Hallazgo | Gravedad | Dónde se corrige |
|---|----------|----------|------------------|
| 1 | Columnas de Yahoo renombradas por posición: los activos quedaron cruzados | **Crítica** | `datos.renombrar_yahoo`, `datos.validar_columnas` |
| 2 | Fuga de información en el Walk-Forward (faltaba purgar las últimas filas) | Alta | `validacion.particiones` |
| 3 | La cobertura del intervalo se aprobaba aunque estuviera descalibrada | Media | `metricas.veredicto_cobertura` (`calibracion_XX`) |
| 4 | No había modelos de referencia ingenuos ni prueba de significancia | Alta | `modelos.REFERENCIAS`, `metricas.r2_relativo`, `metricas.diebold_mariano` |
| 5 | Calendario unión + `ffill` crea días sin negociación con retorno 0 | Media | `features.construir_dataset` |
| 6 | Datos de FRED usados el mismo día en que se publican al día siguiente | Baja | `config.REZAGO_FRED` |
| 7 | WTI negativo (20-abr-2020) produce retornos absurdos | Media | `datos.limpiar` |
| 8 | Ridge sin estandarizar con alpha=1 queda prácticamente en "predecir la media" | Media | modelo `ridge` (con `StandardScaler`) |
| 9 | Yahoo `COP=X` llega con un día de desfase respecto al cierre de NY | Media | Pendiente (experimento E-08) |

## 1. Columnas cruzadas (crítico)

```python
tickers = ["CIB", "EC", "COP=X", "CL=F", "^GSPC"]
df_yf = yf.download(tickers, ...)["Close"]
df_yf.columns = ["WTI_Crude", "USD_COP", "Bancolombia_CIB", "Ecopetrol_EC", "SP500_Close"]
```

`yfinance` devuelve las columnas en **orden alfabético** (`CIB, CL=F, COP=X, EC, ^GSPC`), no en el
orden pedido. Al asignar los nombres por posición quedó:

| Columna en el notebook | Dato real |
|---|---|
| `WTI_Crude` | Bancolombia (CIB) |
| `USD_COP` | Petróleo WTI |
| `Bancolombia_CIB` | Dólar USD/COP |
| `Ecopetrol_EC` | Ecopetrol (correcto por casualidad) |
| `SP500_Close` | S&P 500 (correcto por casualidad) |

La propia tabla del notebook lo delata: "USD_COP" tiene un mínimo de **−37,63** (el WTI negativo de
abril de 2020) y "Bancolombia_CIB" vale ~3.756 en promedio (la TRM).

**Consecuencias:**

* `Feature_Retorno_WTI_5d` era en realidad el retorno de Bancolombia, y `Feature_Retorno_USDCOP_5d`
  el del petróleo.
* Las conclusiones de correlación están mal etiquetadas:

| Afirmación del notebook | Lo que se midió en realidad | Valor correcto (retornos diarios, 2018-2026) |
|---|---|---|
| Petróleo vs. Ecopetrol: 0,57 | Bancolombia vs. Ecopetrol | EC vs. WTI: **0,48** |
| Dólar vs. Ecopetrol: 0,24 ("inversa") | WTI vs. Ecopetrol | EC vs. USD/COP: **0,01** (−0,34 con el desfase corregido, ver §9) |
| Dólar vs. Bancolombia: 0,02 | WTI vs. USD/COP | CIB vs. USD/COP: **−0,05** (−0,35 con el desfase corregido) |

Además, el texto "0,24 … generalmente inversa" se contradecía con el signo positivo.

**Corrección:** se selecciona y renombra por ticker (`precios[list(TICKERS)].rename(columns=TICKERS)`)
y una prueba automática lo vigila (`tests/test_datos_features.py`). Como el notebook original guarda
el mismo `dataset_financiero_unificado.csv`, `datos.cargar` y `datos.descargar` además validan que la
mediana de cada precio sea plausible (`config.RANGOS_PLAUSIBLES`): un CSV con las columnas cruzadas
falla con un error explícito en lugar de leerse en silencio.

## 2. Fuga de información en el Walk-Forward

El objetivo de la fila `j` es el retorno de `j` a `j+5`, que solo se conoce al cierre de `j+5`. Al
reentrenar en la fila `i`, el notebook usaba `X.iloc[:i]`, que incluye las filas `i-4 … i-1`, cuyos
objetivos dependen de precios **posteriores** a `i`. Es una fuga pequeña (4 de ~1.600 filas por
bloque) pero invalida la afirmación de "validación rigurosa".

**Corrección:** se entrena con `[0, i - h + 1)`. `tests/test_validacion.py` comprueba para
horizontes 1, 5 y 20 que toda fila de entrenamiento cumpla `j + h <= i`, y además espía las filas
que `walk_forward` le pasa realmente a `fit` (esa prueba falla si se vuelve a entrenar con `[0, i)`).

## 3. Interpretación de la cobertura

El notebook aprobaba la cobertura del 65 % si era ≥ 60 % y la del 90 % si era ≥ 85 %. Las coberturas
obtenidas (76 % y 95 %) **no** cumplen: un intervalo que cubre de más es demasiado ancho y comunica
más incertidumbre de la real. Un intervalo está calibrado si queda cerca del nivel (aquí ±5 puntos).

Además, el intervalo se construía con la desviación estándar de los residuos **dentro de muestra**
y suponiendo normalidad. El proyecto ofrece dos métodos:

* `normal`: réplica del notebook (z = 0,9346 para 65 %).
* `empirico` (por defecto): cuantiles de los residuos **fuera de muestra** ya observados (intervalo
  conforme), que capturan colas anchas y asimetría.

Con datos corregidos: `normal` da 71,6 % / 92,2 % y `empirico` 58,5 % / 86,1 % (mejor modelo,
Ecopetrol). Ninguno está bien calibrado al 65 %; ver bitácora.

El veredicto (`metricas.veredicto_cobertura`, tolerancia ±5 puntos) ahora viaja con los resultados:
`calibracion_XX` en las métricas, `calibracion` en el análisis publicado y en la API, y el sitio lo usa
para su texto en lugar de una frase fija ("Casi cumple").

## 4. Faltaban referencias ingenuas

El notebook comparaba Ridge contra Random Forest, pero no contra "pronosticar 0" o "pronosticar la
media". El R² negativo ya indicaba que ningún modelo le ganaba a la media del periodo de prueba. Sin
esa vara de medir no se puede afirmar que exista oportunidad predictiva.

**Corrección:** los modelos `cero` y `media` corren siempre, y se reporta el p-valor de
Diebold-Mariano (con varianza Newey-West, porque los retornos a 5 días se solapan) contra ambos.
También se reporta `r2_vs_media`: el R² fuera de muestra frente a la media **histórica** (la que se
conocía al pronosticar), no frente a la media del periodo de prueba como el `r2` clásico. La señal
solo se considera validada si el modelo le gana a ambas referencias, con significancia. Ejemplo:
Ridge en Bancolombia le gana a "pronosticar 0" (R² +0,024) pero no a la media histórica (−0,001).

## 5. Calendario

`df_yf.join(df_fred)` y luego `ffill()` produce filas en días en que la NYSE no abrió (el USD/COP sí
cotiza). En esos días el precio de Ecopetrol se repite y aparece un retorno de 0 % que no existió, y
"5 días" deja de ser "5 días hábiles de bolsa".

**Corrección:** el calendario del dataset es el de los días en que negocia el activo; las variables
externas se rellenan con su último valor conocido.

## 6. Rezago de publicación de FRED

`DGS10` y `T10Y2Y` del día `t` se publican el día hábil siguiente. Usarlos en `t` es una fuga leve.
**Corrección:** `REZAGO_FRED = 1`.

## 7. WTI negativo

El 20-abr-2020 el futuro del WTI cerró en −37,63 USD. Los retornos porcentuales alrededor de ese día
son absurdos (divisiones por valores cercanos a 0 o negativos). **Corrección:** precios ≤ 0 se
marcan como faltantes y se rellenan con el último dato válido.

## 8. Ridge sin estandarizar

Las variables son del orden de 0,01. Con `Ridge(alpha=1.0)` sin escalar, la penalización domina y los
coeficientes se encogen casi a 0: el modelo termina prediciendo ~la media. Por eso Ridge y la media
dan resultados casi idénticos. El proyecto conserva `ridge_notebook` como réplica y agrega `ridge`
con `StandardScaler`.

## 9. Desfase del USD/COP de Yahoo (pendiente)

La barra diaria de `COP=X` con fecha `t+1` contiene el movimiento ocurrido durante la sesión de NY
del día `t`:

| Desfase del USD/COP | corr. con EC | corr. con CIB |
|---|---|---|
| mismo día | 0,01 | −0,05 |
| barra del día siguiente | **−0,34** | **−0,35** |

Usarlo tal cual no genera fuga (es información vieja), pero la variable del dólar llega con un día de
retraso y pierde poder explicativo. Opciones a evaluar (experimento E-08): usar la TRM oficial del
Banco de la República, otra fuente con hora de cierre conocida, o documentar a qué hora se genera la
predicción y alinear en consecuencia.

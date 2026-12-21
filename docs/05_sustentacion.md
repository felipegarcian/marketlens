# Guía de sustentación — MarketLens

Formato del curso: **10 minutos de exposición** y **10 minutos de preguntas**. No se exige presentación:
el recorrido se puede hacer sobre el sitio, el notebook y los diagramas.

**Equipo:** Luis Felipe García · María del Carmen Torres Jaramillo · Valeria Henao

## Recorrido sugerido (10 minutos)

| Min. | Punto que pide el curso | Qué mostrar | Mensaje clave |
|---|---|---|---|
| 0–2 | **1. Problema resuelto** | Landing: titular y ficha de Ecopetrol | Los inversionistas pequeños deciden con "predicciones" que no dicen cuánta incertidumbre tienen ni cómo les ha ido. Preguntamos: ¿se le puede ganar a un modelo ingenuo?, ¿qué tan ancho es el error?, ¿cuándo deja de servir? |
| 2–5 | **2. Cómo se resolvió** | Pestañas "Cómo está construido" (arquitectura y pipeline) y, de forma general, `notebooks/02_pipeline_walk_forward.ipynb` | Datos públicos (Yahoo Finance y FRED, desde 2018), 5 variables sin mirar el futuro, regresión Ridge, validación walk-forward con 34 reentrenamientos y 668 días de prueba, rango del 90 % con los errores reales fuera de muestra. API FastAPI en Render y agente con un modelo de lenguaje (hoy Groq; el proveedor se cambia por configuración) |
| 5–8 | **3. Resultado final y próximos pasos** | Clic en "Ver proyección", las tres respuestas, el backtest día a día y la cobertura por volatilidad; una pregunta al agente | Todavía no le ganamos a un modelo ingenuo; el rango del 90 % acierta 87–88 %, y en volatilidad alta baja a 83–84 %. El producto vale por medir el riesgo con honestidad, no por prometer señal |
| 8–10 | **4. Lecciones aprendidas** | `docs/02_revision_notebook.md` | Ver la lista de abajo |

## Lecciones aprendidas

1. **Revisar los datos antes que el modelo.** `yfinance` ordena las columnas alfabéticamente y el
   notebook original las renombraba por posición: "WTI" era en realidad Bancolombia. Todas las
   conclusiones iniciales estaban cruzadas. Ahora el código revisa que cada precio tenga valores
   plausibles y se detiene si encuentra columnas cruzadas.
2. **La validación puede mentir.** Sin purgar los 4 días cuyo resultado aún no se conocía, el
   backtest usaba información del futuro. Una prueba automática lo vigila.
3. **Siempre comparar con un modelo ingenuo.** Pronosticar 0 % o el promedio histórico es la vara de
   medir; un R² negativo ya avisaba que no le ganábamos. En Bancolombia el modelo le gana a "0 %"
   pero no al promedio: le ganarle a una sola referencia no basta.
4. **Un intervalo se juzga por su calibración.** El 90 % no es "más preciso" que el 65 %: es más ancho,
   pero cumple mejor lo que promete. Cubrir de más también es fallar: 76 % para un rango del 65 % es
   un rango demasiado ancho.
5. **Un agente necesita datos y límites.** Responde con herramientas que leen el modelo; su clave y
   sus instrucciones viven en Render, no en el repositorio, y no da recomendaciones de inversión.

## Próximos pasos

* **Experimento E-08:** alinear el USD/COP de Yahoo, que llega con un día de rezago.
* Probar variables nuevas (volumen, noticias, régimen de volatilidad) contra los mismos criterios
  go/no-go de [01_ficha_proyecto.md](01_ficha_proyecto.md).
* Ajustar el ancho del rango según la volatilidad para recuperar la cobertura en mercados agitados.
* Reentrenar automáticamente después de cada cierre y ampliar a más acciones colombianas.

## Preguntas probables

| Pregunta | Respuesta corta |
|---|---|
| ¿Por qué publicar un modelo que no le gana al ingenuo? | Porque el valor está en el rango y en su historial: decimos cuánto puede fallar y cuándo falla más. El valor central se muestra solo como referencia |
| ¿Cómo saben que no hay fuga de información? | Entre entrenamiento y prueba se dejan fuera los 4 días cuyo resultado aún no se conocía, y una prueba automática revisa qué filas recibe el modelo al entrenar |
| ¿Por qué no usan el R² normal? | Compara contra el promedio del periodo de prueba, que nadie conocía al pronosticar. Usamos el R² frente al promedio histórico y frente a 0 % |
| ¿Qué es walk-forward? | Simular el uso real: entrenar con el pasado, pronosticar los siguientes 20 días, avanzar y repetir, sin mirar nunca el futuro |
| ¿Por qué Ridge y no algo más complejo? | Random Forest no fue mejor; con datos tan ruidosos lo simple es más estable |
| ¿El agente puede inventar cifras? | Está instruido para usar solo las herramientas, que leen el mismo paquete del modelo que usa el sitio |
| ¿Dónde está la clave de Groq? | Solo en Render, como variable de entorno; nunca en GitHub ni en el HTML |
| ¿Dependen de Groq? | No. El agente habla con cualquier API compatible con OpenAI: OpenRouter o un modelo local se configuran con `AGENTE_URL`, `AGENTE_MODELO` y `AGENTE_API_KEY` |

## Evidencias para subir (carpeta "Proyectos Finales / Solución a los proyectos")

* `notebooks/` (el original y el pipeline completo)
* El paquete del proyecto (`dist/MarketLens.zip`), sin la carpeta `secretos/`
* Los diagramas de `docs/diagramas/` (SVG para la presentación, HTML interactivo)
* El enlace del sitio publicado y de la API, cuando estén en Render

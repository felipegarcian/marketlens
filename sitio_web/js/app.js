// Landing de MarketLens: héroe con cifras reales, ficha por acción, proyección activa,
// variables del modelo y análisis del error. Todo el texto dinámico existe en español e inglés.
(function () {
  "use strict";
  // Dirección de la API (sin "/" al final). En local se usa uvicorn en el puerto 8000;
  // también puede forzarse con ?api=https://...
  const LOCAL = ["localhost", "127.0.0.1", ""].includes(location.hostname);
  const API = new URLSearchParams(location.search).get("api")
    || (LOCAL ? "http://127.0.0.1:8000" : "https://api-marketlens.onrender.com");

  const G = window.MLGraficas, D = window.MARKETLENS, I = window.ML_IDIOMA;
  const T = (es, en) => I.T(es, en);
  const pct = (v, d = 1) => I.pct(v, d), pctSigno = (v, d = 1) => I.pctSigno(v, d), fechaTexto = (s) => I.fechaTexto(s);
  const NOMBRES = { ecopetrol: "Ecopetrol", bancolombia: "Bancolombia" };
  const TICKER = { ecopetrol: "EC", bancolombia: "CIB" };
  const $ = (s) => document.querySelector(s);
  const pp = (v, d = 1) => I.num(v * 100, d);          // puntos porcentuales sin el símbolo
  const num = (v, d = 3) => I.num(v, d);
  const numero = (v, d = 2) => I.local(v, d);
  const usd = (v) => numero(v) + " US$";

  let activo = "ecopetrol";
  let consulta = 0;      // evita que una respuesta tardía pise la de otra acción
  let ultima = null;     // última proyección pintada, para repintarla al cambiar de idioma

  if (!D) {
    $("#resultado").innerHTML = '<p class="aviso atencion">Faltan los datos del sitio (datos/marketlens.js). Ejecute <code>python -m retorno5d.entrenar --todos</code>.</p>';
    return;
  }

  // ------------------------------------------------------------ Héroe: cifras de prueba reales
  function pintarHeroe() {
    const rs = Object.values(D.activos).map((a) => a.analisis.resumen);
    const cob = rs.map((r) => r.cobertura).sort((a, b) => a - b);
    const campos = {
      dias: rs[0].dias_prueba.toLocaleString(I.lang === "en" ? "en-US" : "es-CO"),
      vueltas: String(rs[0].reentrenamientos),
      cobertura: cob.length > 1 ? `${I.num(cob[0] * 100)}–${pct(cob[cob.length - 1])}` : pct(cob[0]),
    };
    document.querySelectorAll("[data-heroe]").forEach((n) => (n.textContent = campos[n.dataset.heroe]));
  }

  // ------------------------------------------------------------ Proyección
  const icono = {
    atencion: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M12 18v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12.5l3 3 5-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  };

  function normalizarApi(d) {
    return {
      fecha_base: d.fecha_base, fecha_objetivo: d.fecha_objetivo_aprox, precio: d.precio_base,
      esperado: d.retorno_esperado, inferior: d.intervalo.inferior, superior: d.intervalo.superior,
      senal: d.backtest.senal_validada, p_media: d.backtest.p_valor_vs_media,
    };
  }
  function normalizarCopia(a) {
    const p = D.activos[a].pronostico, r = D.activos[a].analisis.resumen;
    return {
      fecha_base: p.fecha_base, fecha_objetivo: p.fecha_objetivo_aprox, precio: p.precio_base,
      esperado: p.retorno_esperado, inferior: p.inferior, superior: p.superior,
      senal: D.activos[a].senal_validada, p_media: r.p_valor_vs_media,
    };
  }

  function textoFuente(tipo) {
    const entrenado = fechaTexto(D.activos[activo].entrenado.slice(0, 10));
    return tipo === "vivo"
      ? T("Fuente: API de MarketLens en vivo · no es una recomendación de inversión.", "Source: live MarketLens API · not investment advice.")
      : T(`Copia del entrenamiento del ${entrenado}. No es una recomendación de inversión.`, `Snapshot from the ${entrenado} training run. Not investment advice.`);
  }

  function pintarProyeccion(p, tipo) {
    ultima = { p, tipo };
    const lim = Math.max(Math.abs(p.inferior), Math.abs(p.superior)) * 1.3;
    const x = (v) => ((v + lim) / (2 * lim)) * 100;
    const precioInf = p.precio * (1 + p.inferior), precioSup = p.precio * (1 + p.superior);
    const a = T("a", "to");
    const aviso = p.senal
      ? `<div class="aviso ok">${icono.ok}<span>${T("En el backtest el modelo superó a los modelos ingenuos con significancia estadística.", "In the backtest the model beat the naive baselines with statistical significance.")}</span></div>`
      : `<div class="aviso atencion">${icono.atencion}<span>${T(
        `<b>Lee el rango, no el punto.</b> El modelo todavía no le gana a un modelo ingenuo (p = ${num(p.p_media)}), así que el valor central es solo referencia. El rango sí refleja el riesgo observado.`,
        `<b>Read the range, not the point.</b> The model doesn't beat a naive baseline yet (p = ${num(p.p_media)}), so the central value is only a reference. The range does reflect the risk we observed.`)}</span></div>`;
    $("#resultado").innerHTML = `
      <div class="r-encabezado">${NOMBRES[activo]} (${TICKER[activo]}) · ${T(`del cierre del ${fechaTexto(p.fecha_base)} al ${fechaTexto(p.fecha_objetivo)} aprox.`, `from the ${fechaTexto(p.fecha_base)} close to about ${fechaTexto(p.fecha_objetivo)}`)}</div>
      <div class="r-rango">${pctSigno(p.inferior)} ${a} ${pctSigno(p.superior)}<small>${T("rango del retorno a 5 días con 90 % de confianza", "5-day return range at 90% confidence")}</small></div>
      <div class="regla" role="img" aria-label="${T("Rango de", "Range from")} ${pctSigno(p.inferior)} ${a} ${pctSigno(p.superior)}, ${T("valor central", "central value")} ${pctSigno(p.esperado, 2)}">
        <div class="pista"></div>
        <div class="banda" style="left:${x(p.inferior)}%;width:${x(p.superior) - x(p.inferior)}%"></div>
        <div class="cero" style="left:${x(0)}%"></div>
        <div class="centro" style="left:${x(p.esperado)}%"></div>
      </div>
      <div class="regla-ejes"><span>${pct(-lim, 0)}</span><span>${pct(0, 0)}</span><span>+${pct(lim, 0)}</span></div>
      <dl class="r-datos">
        <div><dt>${T(`En precio (hoy ${usd(p.precio)})`, `In price (now ${usd(p.precio)})`)}</dt><dd>${usd(precioInf)} – ${usd(precioSup)}</dd></div>
        <div><dt>${T("Valor central (referencia)", "Central value (reference)")}</dt><dd>${pctSigno(p.esperado, 2)}</dd></div>
      </dl>
      ${aviso}
      <p class="fuente">${textoFuente(tipo)}</p>`;
  }

  let estadoActual = ["cargando", null];
  function estado(tipo, motivo) {
    estadoActual = [tipo, motivo];
    const entrenado = fechaTexto(D.activos[activo].entrenado.slice(0, 10));
    const textos = {
      cargando: T("Consultando la API…", "Querying the API…"),
      vivo: T("En vivo", "Live"),
      copia: motivo === "tiempo"
        ? T(`Copia del ${entrenado} (API sin respuesta)`, `Snapshot from ${entrenado} (API not responding)`)
        : T(`Copia del ${entrenado} (API no disponible)`, `Snapshot from ${entrenado} (API unavailable)`),
    };
    $("#estado-punto").className = "punto " + tipo;
    $("#estado-texto").textContent = textos[tipo];
  }

  // La proyección se muestra desde el inicio con la copia del último entrenamiento y se
  // actualiza sola con la API en vivo (que en el plan gratis puede tardar en despertar).
  async function cargarProyeccion() {
    const id = ++consulta, a = activo;
    pintarProyeccion(normalizarCopia(a), "copia");
    estado("cargando");
    $("#actualizar").disabled = true;
    const control = new AbortController();
    const limite = setTimeout(() => control.abort(), 75000);
    try {
      const r = await fetch(`${API}/pronostico/${a}`, { signal: control.signal });
      if (!r.ok) throw new Error("código " + r.status);
      const datos = normalizarApi(await r.json());
      if (id !== consulta) return;
      pintarProyeccion(datos, "vivo");
      estado("vivo");
    } catch (e) {
      if (id !== consulta) return;
      estado("copia", e.name === "AbortError" ? "tiempo" : "error");
    } finally {
      clearTimeout(limite);
      if (id === consulta) $("#actualizar").disabled = false;
    }
  }

  // ------------------------------------------------------------ Análisis del error
  function tabla(id, encabezados, filas) {
    $(id).innerHTML = "<thead><tr>" + encabezados.map((h) => `<th scope="col">${h}</th>`).join("") + "</tr></thead><tbody>" +
      filas.map((f) => "<tr>" + f.map((c) => `<td>${c}</td>`).join("") + "</tr>").join("") + "</tbody>";
  }
  const regimen = (g) => ({ baja: T("Baja", "Low"), media: T("Media", "Medium"), alta: T("Alta", "High") })[g];
  const NOMBRE_VARIABLE = {
    ret_activo_5d: ["Retorno de la acción en los últimos 5 días", "Stock return over the last 5 days"],
    vol_activo_20d: ["Volatilidad diaria de la acción (20 días)", "Stock's daily volatility (20 days)"],
    ret_wti_5d: ["Variación del petróleo WTI (5 días)", "WTI crude oil change (5 days)"],
    ret_usdcop_5d: ["Variación del dólar USD/COP (5 días)", "USD/COP exchange rate change (5 days)"],
    curva_10y_2y: ["Pendiente de la curva de tasas de EE. UU. (10 años - 2 años)", "US yield curve slope (10-year minus 2-year)"],
  };

  function pintarAnalisis() {
    const A = D.activos[activo], an = A.analisis, r = an.resumen;
    const a = T("a", "to");
    document.querySelectorAll("[data-nombre-activo]").forEach((n) => (n.textContent = NOMBRES[activo]));
    const campos = {
      dias_prueba: r.dias_prueba.toLocaleString(I.lang === "en" ? "en-US" : "es-CO"),
      prueba_desde: fechaTexto(r.prueba_desde),
      reentrenamientos: r.reentrenamientos,
      historia: `${A.datos.desde.slice(0, 4)}–${A.datos.hasta.slice(0, 4)}`,
    };
    document.querySelectorAll("[data-campo]").forEach((n) => (n.textContent = campos[n.dataset.campo] ?? "—"));

    // Las cuatro preguntas
    const mejorIngenuo = Math.min(r.mae_cero, r.mae_media);
    $("#r1").textContent = A.senal_validada ? T("Sí", "Yes") : T("Todavía no", "Not yet");
    $("#r1").className = "respuesta" + (A.senal_validada ? "" : " no");
    // Cada referencia se juzga con su propio p-valor: se puede ganarle a una y no a la otra
    // (p. ej. a "pronosticar 0" por la tendencia del periodo, pero no a la media histórica).
    const significativo = (p) => typeof p === "number" && p < 0.05;
    const pCero = `p = ${num(r.p_valor_vs_cero)}`, pMedia = `p = ${num(r.p_valor_vs_media)}`;
    const vsCero = significativo(r.p_valor_vs_cero), vsMedia = significativo(r.p_valor_vs_media);
    const veredictoIngenuo =
      vsCero && vsMedia
        ? T(`La mejora es significativa frente a ambos (${pCero} frente a 0 %; ${pMedia} frente al promedio).`,
            `The improvement is significant against both (${pCero} vs. 0%; ${pMedia} vs. the mean).`)
      : vsCero
        ? T(`La mejora es significativa frente a 0 % (${pCero}), pero no frente al promedio (${pMedia}).`,
            `The improvement is significant against 0% (${pCero}), but not against the mean (${pMedia}).`)
      : vsMedia
        ? T(`La mejora es significativa frente al promedio (${pMedia}), pero no frente a 0 % (${pCero}).`,
            `The improvement is significant against the mean (${pMedia}), but not against 0% (${pCero}).`)
        : T(`La diferencia no es significativa ni frente a 0 % (${pCero}) ni frente al promedio (${pMedia}).`,
            `The difference isn't significant against 0% (${pCero}) or against the mean (${pMedia}).`);
    $("#r1-texto").textContent = T(
      `Error promedio del modelo: ${pct(r.mae_modelo, 2)}. Pronosticar 0 %: ${pct(r.mae_cero, 2)}; pronosticar el promedio: ${pct(r.mae_media, 2)}. ${veredictoIngenuo}`,
      `Model's average error: ${pct(r.mae_modelo, 2)}. Forecasting 0%: ${pct(r.mae_cero, 2)}; forecasting the historical mean: ${pct(r.mae_media, 2)}. ${veredictoIngenuo}`);
    $("#r2").textContent = `± ${pct(r.ancho_promedio / 2, 0)}`;
    $("#r2-texto").textContent = T(
      `El rango del 90 % mide en promedio ${pp(r.ancho_promedio)} puntos de ancho y contuvo el resultado real el ${pct(r.cobertura)} de las veces (meta: 90 %).`,
      `The 90% range is ${pp(r.ancho_promedio)} points wide on average and contained the actual outcome ${pct(r.cobertura)} of the time (target: 90%).`);
    const alta = an.por_volatilidad.find((g) => g.regimen === "alta");
    const minMovil = Math.min(...an.cobertura_movil.valor);
    $("#r3").textContent = T("Mercado agitado", "Choppy markets");
    $("#r3-texto").textContent = T(
      `Con volatilidad alta el rango acierta ${pct(alta.cobertura)} en vez de 90 %, y en algunas ventanas de 60 días cayó a ${pct(minMovil, 0)}. Ahí aparecen los peores fallos.`,
      `When volatility is high the range hits ${pct(alta.cobertura)} instead of 90%, and in some 60-day windows it fell to ${pct(minMovil, 0)}. That's where the worst misses happen.`);
    // Calibrado solo si la cobertura queda cerca del nivel: cubrir de más también es fallar.
    const nivel = Math.round(r.nivel * 100);
    const tolerancia = pp(r.tolerancia_cobertura ?? 0.05, 0);
    const lecturaCobertura = {
      "calibrado": T(`Queda a menos de ${tolerancia} puntos de la meta: el rango está calibrado.`,
                     `It's within ${tolerancia} points of the target: the range is calibrated.`),
      "demasiado ancho": T("Cubre más de lo prometido: el rango es más ancho de lo necesario y exagera la incertidumbre.",
                           "It covers more than promised: the range is wider than needed and overstates the uncertainty."),
      "demasiado angosto": T("Cubre menos de lo prometido: el rango es demasiado estrecho y subestima el riesgo.",
                             "It covers less than promised: the range is too narrow and understates the risk."),
    }[r.calibracion] ?? "";
    const fuera = r.fallos_arriba + r.fallos_abajo;
    $("#r4").textContent = pct(r.cobertura);
    $("#r4").className = "respuesta" + (r.calibracion && r.calibracion !== "calibrado" ? " no" : "");
    $("#r4-texto").textContent = T(
      `El rango prometía acertar ${nivel} % y acertó ${pct(r.cobertura)}: ${fuera} de ${r.dias_prueba} resultados quedaron fuera. ${lecturaCobertura}`,
      `The range promised ${nivel}% and delivered ${pct(r.cobertura)}: ${fuera} of ${r.dias_prueba} outcomes fell outside. ${lecturaCobertura}`);

    // Gráficas
    G.pesos($("#fig-pesos .grafica"), an.importancia.map((v) => ({ ...v, nombre: NOMBRE_VARIABLE[v.variable] ? T(...NOMBRE_VARIABLE[v.variable]) : v.nombre })));
    G.walkForward($("#fig-walk .grafica"), {
      reentrenamientos: r.reentrenamientos, desde: fechaTexto(A.datos.desde), prueba_desde: fechaTexto(r.prueba_desde), hasta: fechaTexto(r.prueba_hasta),
    });
    G.backtest($("#fig-backtest .grafica"), an.serie);
    $("#lectura-backtest").textContent = T(
      `En ${r.dias_prueba} días el resultado quedó fuera del rango ${r.fallos_arriba + r.fallos_abajo} veces (${r.fallos_arriba} por encima y ${r.fallos_abajo} por debajo): ${pct(1 - r.cobertura)} de fallos frente al 10 % esperado. El valor central casi no se mueve de 0: el modelo apenas encuentra señal.`,
      `Over ${r.dias_prueba} days the outcome fell outside the range ${r.fallos_arriba + r.fallos_abajo} times (${r.fallos_arriba} above, ${r.fallos_abajo} below): a ${pct(1 - r.cobertura)} miss rate versus the expected 10%. The central value barely moves off 0: the model finds very little signal.`);

    const filasMae = [
      { etiqueta: T("Modelo MarketLens", "MarketLens model"), valor: r.mae_modelo, destacado: true },
      { etiqueta: T("Promedio histórico", "Historical mean"), valor: r.mae_media },
      { etiqueta: T("Pronosticar 0 %", "Forecast 0%"), valor: r.mae_cero },
    ];
    G.barras($("#fig-mae .grafica"), filasMae, (v) => pct(v, 2));
    $("#lectura-mae").textContent = T(
      `Diferencia con el mejor ingenuo: ${pp(r.mae_modelo - mejorIngenuo, 2)} puntos. p-valor frente a 0 %: ${num(r.p_valor_vs_cero)}; frente al promedio: ${num(r.p_valor_vs_media)}. Para hablar de mejora real tendría que ser menor que 0,05.`,
      `Gap to the best naive baseline: ${pp(r.mae_modelo - mejorIngenuo, 2)} points. p-value vs. 0%: ${num(r.p_valor_vs_cero)}; vs. the mean: ${num(r.p_valor_vs_media)}. A real improvement would need it below 0.05.`);
    tabla("#tabla-mae", [T("Modelo", "Model"), T("Error absoluto medio", "Mean absolute error")], filasMae.map((f) => [f.etiqueta, pct(f.valor, 3)]));

    G.histograma($("#fig-hist .grafica"), an.histograma, r.error_p05, r.error_p95);
    const maxError = Math.max(...an.peores_fallos.map((f) => Math.abs(f.real - f.prediccion)));
    $("#lectura-hist").textContent = T(
      `El 90 % de los errores quedó entre ${pctSigno(r.error_p05)} y ${pctSigno(r.error_p95)}, pero las colas son largas: el peor error fue de ${pct(maxError)}.`,
      `90% of the errors fell between ${pctSigno(r.error_p05)} and ${pctSigno(r.error_p95)}, but the tails are long: the worst error was ${pct(maxError)}.`);

    G.puntos($("#fig-regimen .grafica"), an.por_volatilidad.map((g) => ({
      etiqueta: T(`Volatilidad ${g.regimen}`, `${regimen(g.regimen)} volatility`), valor: g.cobertura,
      detalle: T(`${pp(g.vol_diaria_desde)}–${pp(g.vol_diaria_hasta)} % diario`, `${pp(g.vol_diaria_desde)}–${pp(g.vol_diaria_hasta)}% daily`),
    })), r.nivel);
    const baja = an.por_volatilidad[0], media = an.por_volatilidad[1];
    $("#lectura-regimen").textContent = T(
      `Con volatilidad baja o media el rango acierta ${pct(baja.cobertura)} y ${pct(media.cobertura)}; con volatilidad alta baja a ${pct(alta.cobertura)}. Cuando el mercado se agita, el rango se queda corto.`,
      `With low or medium volatility the range hits ${pct(baja.cobertura)} and ${pct(media.cobertura)}; with high volatility it drops to ${pct(alta.cobertura)}. When markets get choppy, the range falls short.`);
    tabla("#tabla-regimen", [T("Volatilidad", "Volatility"), T("Días", "Days"), T("Cobertura", "Coverage"), T("Error modelo", "Model error"), T("Error 0 %", "0% error"), T("Ancho", "Width")],
      an.por_volatilidad.map((g) => [regimen(g.regimen), g.dias, pct(g.cobertura), pct(g.mae_modelo, 2), pct(g.mae_cero, 2), pp(g.ancho_promedio) + T(" pts", " pts")]));

    G.cobertura($("#fig-movil .grafica"), an.cobertura_movil, r.nivel);
    const iMin = an.cobertura_movil.valor.indexOf(minMovil);
    $("#lectura-movil").textContent = T(
      `La peor ventana terminó el ${fechaTexto(an.cobertura_movil.fechas[iMin])} con ${pct(minMovil, 0)} de aciertos. La cobertura sube y baja por rachas: el modelo no se adapta solo a un cambio brusco de régimen.`,
      `The worst window ended on ${fechaTexto(an.cobertura_movil.fechas[iMin])} with a ${pct(minMovil, 0)} hit rate. Coverage comes in streaks: the model doesn't adapt on its own to a sudden regime change.`);
    tabla("#tabla-periodo", [T("Semestre", "Half-year"), T("Días", "Days"), T("Cobertura", "Coverage"), T("Error modelo", "Model error"), T("Error promedio", "Mean error"), T("Error 0 %", "0% error")],
      an.por_periodo.map((p) => [I.lang === "en" ? p.periodo.replace("-S", " H") : p.periodo, p.dias, pct(p.cobertura), pct(p.mae_modelo, 2), pct(p.mae_media, 2), pct(p.mae_cero, 2)]));

    tabla("#tabla-fallos", [T("Fecha del pronóstico", "Forecast date"), T("Proyectado", "Forecast"), T("Rango del 90 %", "90% range"), T("Real", "Actual"), "Error"],
      an.peores_fallos.map((f) => [fechaTexto(f.fecha), pctSigno(f.prediccion), `${pctSigno(f.inferior)} ${a} ${pctSigno(f.superior)}`, `<b>${pctSigno(f.real)}</b>`, pctSigno(f.real - f.prediccion)]));

    $("#actualizado").textContent = T(
      `modelo entrenado el ${fechaTexto(A.entrenado.slice(0, 10))} con datos hasta el ${fechaTexto(A.datos.hasta)}`,
      `model trained on ${fechaTexto(A.entrenado.slice(0, 10))} with data through ${fechaTexto(A.datos.hasta)}`);
  }

  // ------------------------------------------------------------ Ficha de la acción
  const FICHA = {
    ecopetrol: { nombre: "Ecopetrol S.A. (ADR)", bolsa: "EC:NYSE" },
    bancolombia: { nombre: "Bancolombia S.A. (ADR)", bolsa: "CIB:NYSE" },
  };
  let dias = 252;
  const flecha = (sube) => sube
    ? '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor"/><path d="M8 4.5v7M5 7.5l3-3 3 3" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor"/><path d="M8 4.5v7M5 8.5l3 3 3-3" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function chip(v, { tasa = false, texto = false } = {}) {
    const sube = v >= 0;
    const valor = tasa ? `${sube ? "+" : "−"}${numero(Math.abs(v))} pp` : pctSigno(v, 2);
    return `<span class="chip ${sube ? "sube" : "baja"}${texto ? " texto" : ""}">${flecha(sube)}${valor}</span>`;
  }
  function valorContexto(c) {
    if (c.es_tasa) return numero(c.ultimo) + " pp";
    if (c.simbolo === "USD/COP" || c.simbolo === "S&P 500") return numero(c.ultimo, 0);
    return numero(c.ultimo) + " US$";
  }

  function pintarFicha() {
    const A = D.activos[activo], M = A.mercado;
    $("#q-nombre").textContent = FICHA[activo].nombre;
    $("#q-bolsa").textContent = FICHA[activo].bolsa;
    if (!M) return;
    $("#q-ultimo").textContent = numero(M.ultimo) + " US$";
    const v = $("#q-var");
    v.outerHTML = chip(M.var_1d).replace('class="chip', 'id="q-var" class="chip');
    $("#q-fecha").textContent = T(
      `Cierre del ${fechaTexto(M.fecha)} · variación del último día · precio del ADR en dólares (Yahoo Finance)`,
      `Close of ${fechaTexto(M.fecha)} · last-day change · ADR price in US dollars (Yahoo Finance)`);
    G.precio($("#fig-precio .grafica"), { fechas: M.fechas.slice(-dias), valores: M.valores.slice(-dias) }, (x) => numero(x));
    const r = A.analisis.resumen, p = A.pronostico;
    const filas = [
      [T("Cierre", "Close"), numero(M.ultimo) + " US$"],
      [T("Variación 5 días", "5-day change"), pctSigno(M.var_5d, 2)],
      [T("Mínimo 52 sem.", "52-week low"), numero(M.minimo) + " US$"],
      [T("Máximo 52 sem.", "52-week high"), numero(M.maximo) + " US$"],
      [T("Volatilidad diaria (20 d)", "Daily volatility (20d)"), pct(M.vol_20d, 2)],
      [T("Rango 90 % a 5 días", "5-day 90% range"), `${pctSigno(p.inferior)} ${T("a", "to")} ${pctSigno(p.superior)}`],
      [T("Acierto del rango (backtest)", "Range hit rate (backtest)"), pct(r.cobertura)],
      [T("Error medio a 5 días", "Mean 5-day error"), pct(r.mae_modelo, 2)],
    ];
    $("#q-clave").innerHTML = filas.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join("");
  }

  // Pestañas con las acciones en seguimiento
  function pintarTabs() {
    const activos = ["ecopetrol", "bancolombia"].filter((a) => D.activos[a] && D.activos[a].mercado);
    $("#tabs-activos").innerHTML = activos.map((a) => {
      const M = D.activos[a].mercado;
      return `<button type="button" role="tab" class="tab-activo" data-activo="${a}" aria-selected="${a === activo}">
        <span class="tab-id"><span class="sim">${TICKER[a]}</span><span class="nom">${NOMBRES[a]}</span></span>
        <span class="spark" data-spark="${a}"></span>
        <span class="valores"><span class="val">${numero(M.ultimo)} US$</span>${chip(M.var_1d, { texto: true })}</span>
      </button>`;
    }).join("");
    activos.forEach((a) => {
      const M = D.activos[a].mercado;
      G.sparkline(document.querySelector(`[data-spark="${a}"]`), M.valores.slice(-21), M.var_1d >= 0);
    });
  }

  // Volatilidad diaria móvil de 20 días (desviación de los retornos logarítmicos)
  function volatilidadMovil(valores, ventana = 20, puntos = 21) {
    const ret = valores.slice(1).map((v, i) => Math.log(v / valores[i]));
    const salida = [];
    for (let fin = ret.length - puntos + 1; fin <= ret.length; fin++) {
      const tramo = ret.slice(fin - ventana, fin);
      const media = tramo.reduce((s, x) => s + x, 0) / tramo.length;
      salida.push(Math.sqrt(tramo.reduce((s, x) => s + (x - media) ** 2, 0) / (tramo.length - 1)));
    }
    return salida;
  }

  // Variables del modelo: qué son, por qué importan, su último dato y su peso para la acción elegida
  const POR_QUE = {
    ret_activo_5d: ["Impulso reciente del ADR", "Recent momentum of the ADR"],
    vol_activo_20d: ["Qué tan agitada está la acción (diaria)", "How choppy the stock is (daily)"],
    ret_wti_5d: ["Mueve los ingresos de Ecopetrol", "Drives Ecopetrol's revenue"],
    ret_usdcop_5d: ["Los ADR cotizan en dólares", "The ADRs trade in dollars"],
    curva_10y_2y: ["Apetito por riesgo en EE. UU.", "US risk appetite"],
  };
  const flechaPequena = (sube) => flecha(sube);
  // Tarjeta estilo "acciones relacionadas": símbolo, nombre, dato, variación grande y minigráfica
  function tarjeta({ sim, nom, dato, cambio, tono, peso, porque, contexto }, i) {
    const pesoTxt = peso === undefined ? "" :
      `<span class="tv-peso" title="${T("Cambio en la proyección si la variable sube una desviación estándar", "Change in the forecast if the feature rises one standard deviation")}">${T("peso", "weight")} ${peso >= 0 ? "+" : "−"}${pp(Math.abs(peso), 2)} pp</span>`;
    const etiqueta = contexto ? `<span class="tv-peso contexto" title="${T("No entra al modelo", "Not used by the model")}">${T("contexto", "context")}</span>` : pesoTxt;
    const cambioHtml = tono === "neutro"
      ? `<span class="tv-cambio neutro">${cambio}</span>`
      : `<span class="tv-cambio ${tono}">${cambio}${flechaPequena(tono === "sube")}</span>`;
    return `<li class="tarjeta-var${contexto ? " es-contexto" : ""}">
        <div class="tv-cabeza"><span class="tv-sim">${sim}</span>${etiqueta}</div>
        <span class="tv-nom" title="${nom}">${nom}</span>
        <span class="tv-dato">${dato}</span>
        ${cambioHtml}
        <span class="tv-porque">${porque}</span>
        <span class="tv-spark" data-tarjeta="${i}"></span>
      </li>`;
  }
  function pintarVariables() {
    const A = D.activos[activo], M = A.mercado, ctx = D.contexto || [];
    const peso = Object.fromEntries((A.analisis.importancia || []).map((v) => [v.variable, v.valor]));
    const de = (s) => ctx.find((c) => c.simbolo === s);
    const tonoDe = (v) => (v >= 0 ? "sube" : "baja");
    const tarjetas = [];
    if (M) {
      tarjetas.push({ variable: "ret_activo_5d", sim: `${TICKER[activo]} · 5D`, nom: T("Retorno 5 días", "5-day return"),
        dato: usd(M.ultimo), cambio: pctSigno(M.var_5d, 2), tono: tonoDe(M.var_5d), spark: M.valores.slice(-21) });
      tarjetas.push({ variable: "vol_activo_20d", sim: T("VOL · 20D", "VOL · 20D"), nom: T("Volatilidad diaria", "Daily volatility"),
        dato: T("desviación de 20 días", "20-day std. dev."), cambio: pct(M.vol_20d, 2), tono: "neutro", spark: volatilidadMovil(M.valores) });
    }
    [["ret_wti_5d", "WTI", T("Petróleo WTI", "WTI crude oil")], ["ret_usdcop_5d", "USD/COP", T("Dólar en pesos", "Dollar in pesos")], ["curva_10y_2y", T("10A–2A", "10Y–2Y"), T("Curva de tasas", "Yield curve")]]
      .forEach(([variable, s, nom]) => {
        const c = de(variable === "curva_10y_2y" ? "10A–2A" : s);
        if (!c) return;
        const cambio = c.es_tasa ? `${c.var_5d >= 0 ? "+" : "−"}${numero(Math.abs(c.var_5d))} pp` : pctSigno(c.var_5d, 2);
        tarjetas.push({ variable, sim: s, nom, dato: valorContexto(c), cambio, tono: tonoDe(c.var_5d), spark: c.valores.slice(-21) });
      });
    tarjetas.forEach((tj) => { tj.peso = peso[tj.variable]; tj.porque = T(...POR_QUE[tj.variable]); });
    const sp = de("S&P 500");
    if (sp) tarjetas.push({ sim: "S&P 500", nom: T("Bolsa EE. UU.", "US stocks"), dato: valorContexto(sp),
      cambio: pctSigno(sp.var_5d, 2), tono: tonoDe(sp.var_5d), porque: T("Solo contexto: no entra al modelo", "Context only: not in the model"), contexto: true, spark: sp.valores.slice(-21) });
    $("#lista-variables").innerHTML = tarjetas.map(tarjeta).join("");
    tarjetas.forEach((tj, i) => G.sparkArea(document.querySelector(`[data-tarjeta="${i}"]`), tj.spark, tj.tono));
  }

  // ------------------------------------------------------------ Eventos
  function pintarTodo() {
    pintarHeroe();
    pintarTabs();
    pintarFicha();
    pintarVariables();
    pintarAnalisis();
  }
  function elegir(nuevo) {
    if (!D.activos[nuevo] || nuevo === activo) return;
    activo = nuevo;
    document.querySelectorAll("[data-activo]").forEach((o) => o.setAttribute("aria-selected", String(o.dataset.activo === activo)));
    pintarFicha();
    pintarVariables();
    pintarAnalisis();
    cargarProyeccion();
    document.dispatchEvent(new CustomEvent("activo", { detail: activo }));
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-activo]");
    if (b) elegir(b.dataset.activo);
  });
  document.querySelectorAll(".periodos button").forEach((b) => b.addEventListener("click", () => {
    dias = Number(b.dataset.dias);
    document.querySelectorAll(".periodos button").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    pintarFicha();
  }));
  document.querySelectorAll(".diagramas [role=tab]").forEach((t) => t.addEventListener("click", () => {
    document.querySelectorAll(".diagramas [role=tab]").forEach((o) => {
      o.setAttribute("aria-selected", String(o === t));
      document.getElementById(o.getAttribute("aria-controls")).hidden = o !== t;
    });
  }));
  $("#actualizar").addEventListener("click", cargarProyeccion);
  // Flechas izquierda/derecha entre las pestañas de acciones
  $("#tabs-activos").addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const tabs = [...document.querySelectorAll(".tab-activo")];
    const i = tabs.indexOf(document.activeElement);
    const sig = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    sig.focus();
    elegir(sig.dataset.activo);
  });
  // Cambio de idioma: se repinta todo lo dinámico sin volver a consultar la API
  document.addEventListener("idioma", () => {
    pintarTodo();
    if (ultima) pintarProyeccion(ultima.p, ultima.tipo);
    estado(...estadoActual);
  });
  pintarTodo();
  cargarProyeccion();
})();

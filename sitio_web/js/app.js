// Landing de MarketLens: ficha por acción, proyección activa, variables del modelo y análisis del error.
(function () {
  "use strict";
  // Dirección de la API (sin "/" al final). En local se usa uvicorn en el puerto 8000;
  // también puede forzarse con ?api=https://...
  const LOCAL = ["localhost", "127.0.0.1", ""].includes(location.hostname);
  const API = new URLSearchParams(location.search).get("api")
    || (LOCAL ? "http://127.0.0.1:8000" : "https://api-marketlens.onrender.com");

  const G = window.MLGraficas, D = window.MARKETLENS;
  const { pct, pctSigno, fechaTexto } = G;
  const NOMBRES = { ecopetrol: "Ecopetrol", bancolombia: "Bancolombia" };
  const TICKER = { ecopetrol: "EC", bancolombia: "CIB" };
  const $ = (s) => document.querySelector(s);
  const pp = (v, d = 1) => (v * 100).toFixed(d).replace(".", ",");
  const num = (v, d = 3) => v.toFixed(d).replace(".", ",");
  const usd = (v) => v.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " US$";

  let activo = "ecopetrol";
  let consulta = 0; // evita que una respuesta tardía pise la de otra acción

  if (!D) {
    $("#resultado").innerHTML = '<p class="aviso atencion">Faltan los datos del sitio (datos/marketlens.js). Ejecute <code>python -m retorno5d.entrenar --todos</code>.</p>';
    return;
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

  function pintarProyeccion(p, fuente) {
    const lim = Math.max(Math.abs(p.inferior), Math.abs(p.superior)) * 1.3;
    const x = (v) => ((v + lim) / (2 * lim)) * 100;
    const precioInf = p.precio * (1 + p.inferior), precioSup = p.precio * (1 + p.superior);
    const aviso = p.senal
      ? `<div class="aviso ok">${icono.ok}<span>En el backtest el modelo superó a los modelos ingenuos con significancia estadística.</span></div>`
      : `<div class="aviso atencion">${icono.atencion}<span><b>Lee el rango, no el punto.</b> El modelo todavía no le gana a un modelo ingenuo (p = ${num(p.p_media)}), así que el valor central es solo referencia. El rango sí refleja el riesgo observado.</span></div>`;
    $("#resultado").innerHTML = `
      <div class="r-encabezado">${NOMBRES[activo]} (${TICKER[activo]}) · del cierre del ${fechaTexto(p.fecha_base)} al ${fechaTexto(p.fecha_objetivo)} aprox.</div>
      <div class="r-rango">${pctSigno(p.inferior)} a ${pctSigno(p.superior)}<small>rango del retorno a 5 días con 90 % de confianza</small></div>
      <div class="regla" role="img" aria-label="Rango de ${pctSigno(p.inferior)} a ${pctSigno(p.superior)}, valor central ${pctSigno(p.esperado, 2)}">
        <div class="pista"></div>
        <div class="banda" style="left:${x(p.inferior)}%;width:${x(p.superior) - x(p.inferior)}%"></div>
        <div class="cero" style="left:${x(0)}%"></div>
        <div class="centro" style="left:${x(p.esperado)}%"></div>
      </div>
      <div class="regla-ejes"><span>${pct(-lim, 0)}</span><span>0 %</span><span>+${pct(lim, 0)}</span></div>
      <dl class="r-datos">
        <div><dt>En precio (hoy ${usd(p.precio)})</dt><dd>${usd(precioInf)} – ${usd(precioSup)}</dd></div>
        <div><dt>Valor central (referencia)</dt><dd>${pctSigno(p.esperado, 2)}</dd></div>
      </dl>
      ${aviso}
      <p class="fuente">${fuente}</p>`;
  }

  function estado(tipo, texto) {
    $("#estado-punto").className = "punto " + tipo;
    $("#estado-texto").textContent = texto;
  }

  // La proyección se muestra desde el inicio con la copia del último entrenamiento y se
  // actualiza sola con la API en vivo (que en el plan gratis puede tardar en despertar).
  async function cargarProyeccion() {
    const id = ++consulta, a = activo;
    const entrenado = fechaTexto(D.activos[a].entrenado.slice(0, 10));
    pintarProyeccion(normalizarCopia(a), `Copia del entrenamiento del ${entrenado}. No es una recomendación de inversión.`);
    estado("cargando", "Consultando la API…");
    $("#actualizar").disabled = true;
    const control = new AbortController();
    const limite = setTimeout(() => control.abort(), 75000);
    try {
      const r = await fetch(`${API}/pronostico/${a}`, { signal: control.signal });
      if (!r.ok) throw new Error("código " + r.status);
      const datos = normalizarApi(await r.json());
      if (id !== consulta) return;
      pintarProyeccion(datos, "Fuente: API de MarketLens en vivo · no es una recomendación de inversión.");
      estado("vivo", "En vivo");
    } catch (e) {
      if (id !== consulta) return;
      estado("copia", `Copia del ${entrenado} (API ${e.name === "AbortError" ? "sin respuesta" : "no disponible"})`);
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
  const REGIMEN = { baja: "Baja", media: "Media", alta: "Alta" };

  function pintarAnalisis() {
    const A = D.activos[activo], an = A.analisis, r = an.resumen;
    document.querySelectorAll("[data-nombre-activo]").forEach((n) => (n.textContent = NOMBRES[activo]));
    const campos = {
      dias_prueba: r.dias_prueba.toLocaleString("es-CO"),
      prueba_desde: fechaTexto(r.prueba_desde),
      reentrenamientos: r.reentrenamientos,
      historia: `${A.datos.desde.slice(0, 4)}–${A.datos.hasta.slice(0, 4)}`,
    };
    document.querySelectorAll("[data-campo]").forEach((n) => (n.textContent = campos[n.dataset.campo] ?? "—"));

    // Tres respuestas
    const mejorIngenuo = Math.min(r.mae_cero, r.mae_media);
    $("#r1").textContent = A.senal_validada ? "Sí" : "Todavía no";
    $("#r1").className = "respuesta" + (A.senal_validada ? "" : " no");
    $("#r1-texto").textContent = `Error promedio del modelo: ${pct(r.mae_modelo, 2)}. Pronosticar 0 %: ${pct(r.mae_cero, 2)}; pronosticar el promedio: ${pct(r.mae_media, 2)}. La diferencia no es significativa (p = ${num(r.p_valor_vs_media)}).`;
    $("#r2").textContent = `± ${pp(r.ancho_promedio / 2, 0)} %`;
    $("#r2-texto").textContent = `El rango del 90 % mide en promedio ${pp(r.ancho_promedio)} puntos de ancho y contuvo el resultado real el ${pct(r.cobertura)} de las veces (meta: 90 %).`;
    const alta = an.por_volatilidad.find((g) => g.regimen === "alta");
    const minMovil = Math.min(...an.cobertura_movil.valor);
    $("#r3").textContent = "Mercado agitado";
    $("#r3-texto").textContent = `Con volatilidad alta el rango acierta ${pct(alta.cobertura)} en vez de 90 %, y en algunas ventanas de 60 días cayó a ${pct(minMovil, 0)}. Ahí aparecen los peores fallos.`;
    $("#r4").textContent = pct(r.cobertura);
    $("#r4-texto").textContent = `El rango prometía acertar 90 % y acertó ${pct(r.cobertura)}: ${r.fallos_arriba + r.fallos_abajo} de ${r.dias_prueba} resultados quedaron fuera. Casi cumple, y por eso lo publicamos.`;

    // Gráficas
    G.pesos($("#fig-pesos .grafica"), an.importancia);
    G.walkForward($("#fig-walk .grafica"), {
      reentrenamientos: r.reentrenamientos, desde: fechaTexto(A.datos.desde), prueba_desde: fechaTexto(r.prueba_desde), hasta: fechaTexto(r.prueba_hasta),
    });
    G.backtest($("#fig-backtest .grafica"), an.serie);
    $("#lectura-backtest").textContent = `En ${r.dias_prueba} días el resultado quedó fuera del rango ${r.fallos_arriba + r.fallos_abajo} veces (${r.fallos_arriba} por encima y ${r.fallos_abajo} por debajo): ${pct(1 - r.cobertura)} de fallos frente al 10 % esperado. El valor central casi no se mueve de 0: el modelo apenas encuentra señal.`;

    const filasMae = [
      { etiqueta: "Modelo MarketLens", valor: r.mae_modelo, destacado: true },
      { etiqueta: "Promedio histórico", valor: r.mae_media },
      { etiqueta: "Pronosticar 0 %", valor: r.mae_cero },
    ];
    G.barras($("#fig-mae .grafica"), filasMae, (v) => pct(v, 2));
    $("#lectura-mae").textContent = `Diferencia con el mejor ingenuo: ${pp(r.mae_modelo - mejorIngenuo, 2).replace("-", "−")} puntos. p-valor frente a 0 %: ${num(r.p_valor_vs_cero)}; frente al promedio: ${num(r.p_valor_vs_media)}. Para hablar de mejora real tendría que ser menor que 0,05.`;
    tabla("#tabla-mae", ["Modelo", "Error absoluto medio"], filasMae.map((f) => [f.etiqueta, pct(f.valor, 3)]));

    G.histograma($("#fig-hist .grafica"), an.histograma, r.error_p05, r.error_p95);
    const maxError = Math.max(...an.peores_fallos.map((f) => Math.abs(f.real - f.prediccion)));
    $("#lectura-hist").textContent = `El 90 % de los errores quedó entre ${pctSigno(r.error_p05)} y ${pctSigno(r.error_p95)}, pero las colas son largas: el peor error fue de ${pct(maxError)}.`;

    G.puntos($("#fig-regimen .grafica"), an.por_volatilidad.map((g) => ({
      etiqueta: `Volatilidad ${g.regimen}`, valor: g.cobertura,
      detalle: `${pp(g.vol_diaria_desde)}–${pp(g.vol_diaria_hasta)} % diario`,
    })), r.nivel);
    const baja = an.por_volatilidad[0], media = an.por_volatilidad[1];
    $("#lectura-regimen").textContent = `Con volatilidad baja o media el rango acierta ${pct(baja.cobertura)} y ${pct(media.cobertura)}; con volatilidad alta baja a ${pct(alta.cobertura)}. Cuando el mercado se agita, el rango se queda corto.`;
    tabla("#tabla-regimen", ["Volatilidad", "Días", "Cobertura", "Error modelo", "Error 0 %", "Ancho"],
      an.por_volatilidad.map((g) => [REGIMEN[g.regimen], g.dias, pct(g.cobertura), pct(g.mae_modelo, 2), pct(g.mae_cero, 2), pp(g.ancho_promedio) + " pts"]));

    G.cobertura($("#fig-movil .grafica"), an.cobertura_movil, r.nivel);
    const iMin = an.cobertura_movil.valor.indexOf(minMovil);
    $("#lectura-movil").textContent = `La peor ventana terminó el ${fechaTexto(an.cobertura_movil.fechas[iMin])} con ${pct(minMovil, 0)} de aciertos. La cobertura sube y baja por rachas: el modelo no se adapta solo a un cambio brusco de régimen.`;
    tabla("#tabla-periodo", ["Semestre", "Días", "Cobertura", "Error modelo", "Error promedio", "Error 0 %"],
      an.por_periodo.map((p) => [p.periodo, p.dias, pct(p.cobertura), pct(p.mae_modelo, 2), pct(p.mae_media, 2), pct(p.mae_cero, 2)]));

    tabla("#tabla-fallos", ["Fecha del pronóstico", "Proyectado", "Rango del 90 %", "Real", "Error"],
      an.peores_fallos.map((f) => [fechaTexto(f.fecha), pctSigno(f.prediccion), `${pctSigno(f.inferior)} a ${pctSigno(f.superior)}`, `<b>${pctSigno(f.real)}</b>`, pctSigno(f.real - f.prediccion)]));

    $("#actualizado").textContent = `modelo entrenado el ${fechaTexto(A.entrenado.slice(0, 10))} con datos hasta el ${fechaTexto(A.datos.hasta)}`;
  }

  // ------------------------------------------------------------ Ficha de la acción y seguimiento
  const FICHA = {
    ecopetrol: { nombre: "Ecopetrol S.A. (ADR)", bolsa: "EC:NYSE" },
    bancolombia: { nombre: "Bancolombia S.A. (ADR)", bolsa: "CIB:NYSE" },
  };
  let dias = 252;
  const numero = (v, d = 2) => v.toLocaleString("es-CO", { minimumFractionDigits: d, maximumFractionDigits: d });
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
    $("#q-fecha").textContent = `Cierre del ${fechaTexto(M.fecha)} · variación del último día · precio del ADR en dólares (Yahoo Finance)`;
    G.precio($("#fig-precio .grafica"), { fechas: M.fechas.slice(-dias), valores: M.valores.slice(-dias) }, (x) => numero(x));
    const r = A.analisis.resumen, p = A.pronostico;
    const filas = [
      ["Cierre", numero(M.ultimo) + " US$"],
      ["Variación 5 días", pctSigno(M.var_5d, 2)],
      ["Mínimo 52 sem.", numero(M.minimo) + " US$"],
      ["Máximo 52 sem.", numero(M.maximo) + " US$"],
      ["Volatilidad diaria (20 d)", pct(M.vol_20d, 2)],
      ["Rango 90 % a 5 días", `${pctSigno(p.inferior)} a ${pctSigno(p.superior)}`],
      ["Acierto del rango (backtest)", pct(r.cobertura)],
      ["Error medio a 5 días", pct(r.mae_modelo, 2)],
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
    ret_activo_5d: "Impulso reciente del ADR",
    vol_activo_20d: "Qué tan agitada está la acción (diaria)",
    ret_wti_5d: "Mueve los ingresos de Ecopetrol",
    ret_usdcop_5d: "Los ADR cotizan en dólares",
    curva_10y_2y: "Apetito por riesgo en EE. UU.",
  };
  function filaVariable({ sim, nom, peso, valor, chipHtml, spark, sube }, i, grupo) {
    const pesoTxt = peso === undefined ? "" :
      `<span class="peso">peso ${peso >= 0 ? "+" : "−"}${pp(Math.abs(peso), 2)} pp</span>`;
    return { html: `<li><div class="fila-q">
        <span><span class="sim">${sim}</span><span class="nom">${nom}</span>${pesoTxt}</span>
        <span class="spark" data-${grupo}="${i}"></span>
        <span class="valores"><span class="val">${valor}</span>${chipHtml || ""}</span>
      </div></li>`, spark, sube, grupo, i };
  }
  function pintarVariables() {
    const A = D.activos[activo], M = A.mercado, ctx = D.contexto || [];
    const peso = Object.fromEntries((A.analisis.importancia || []).map((v) => [v.variable, v.valor]));
    const de = (s) => ctx.find((c) => c.simbolo === s);
    const filas = [];
    if (M) {
      filas.push({ variable: "ret_activo_5d", sim: `Retorno 5 d · ${TICKER[activo]}`, valor: pctSigno(M.var_5d, 2), spark: M.valores.slice(-21), sube: M.var_5d >= 0 });
      const vol = volatilidadMovil(M.valores);
      filas.push({ variable: "vol_activo_20d", sim: `Volatilidad 20 d`, valor: pct(M.vol_20d, 2), spark: vol, sube: true });
    }
    [["ret_wti_5d", "WTI", "Petróleo WTI"], ["ret_usdcop_5d", "USD/COP", "Dólar USD/COP"], ["curva_10y_2y", "10A–2A", "Curva 10A–2A"]]
      .forEach(([variable, s, sim]) => {
        const c = de(s);
        if (c) filas.push({ variable, sim, valor: valorContexto(c), chipHtml: chip(c.var_5d, { tasa: c.es_tasa, texto: true }), spark: c.valores.slice(-21), sube: c.var_5d >= 0 });
      });
    const hechas = filas.map((f, i) => filaVariable({ ...f, nom: POR_QUE[f.variable], peso: peso[f.variable] }, i, "var"));
    $("#lista-variables").innerHTML = hechas.map((h) => h.html).join("");
    const extra = ctx.filter((c) => c.simbolo === "S&P 500").map((c, i) => filaVariable({
      sim: c.simbolo, nom: "Bolsa de EE. UU.", valor: valorContexto(c),
      chipHtml: chip(c.var_5d, { texto: true }), spark: c.valores.slice(-21), sube: c.var_5d >= 0 }, i, "ctx"));
    $("#lista-contexto").innerHTML = extra.map((h) => h.html).join("");
    [...hechas, ...extra].forEach((h) => G.sparkline(document.querySelector(`[data-${h.grupo}="${h.i}"]`), h.spark, h.sube));
  }

  // ------------------------------------------------------------ Eventos
  function elegir(nuevo) {
    if (!D.activos[nuevo] || nuevo === activo) return;
    activo = nuevo;
    document.querySelectorAll("[data-activo]").forEach((o) => o.setAttribute("aria-selected", String(o.dataset.activo === activo)));
    pintarFicha();
    pintarVariables();
    pintarAnalisis();
    cargarProyeccion();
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
  pintarTabs();
  pintarFicha();
  pintarVariables();
  pintarAnalisis();
  cargarProyeccion();
})();

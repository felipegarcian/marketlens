// Gráficas de MarketLens en SVG puro (sin librerías): funcionan sin conexión y abriendo el
// archivo directamente. Colores por rol, definidos en estilos.css.
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const I = window.ML_IDIOMA;           // idioma y formato de números (js/idioma.js)
  const T = (es, en) => I.T(es, en);

  function el(tag, attrs, padre) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    if (padre) padre.appendChild(n);
    return n;
  }
  function texto(padre, x, y, contenido, attrs) {
    const t = el("text", Object.assign({ x, y }, attrs || {}), padre);
    t.textContent = contenido;
    return t;
  }
  const escala = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
  const pct = (v, d = 1) => I.pct(v, d);
  const pctSigno = (v, d = 1) => I.pctSigno(v, d);
  const fecha = (s) => { const [a, m, d] = s.split("-").map(Number); return new Date(a, m - 1, d); };
  const fechaTexto = (s) => I.fechaTexto(s);

  function lienzo(contenedor, ancho, alto, etiqueta) {
    contenedor.replaceChildren();
    const svg = el("svg", { viewBox: `0 0 ${ancho} ${alto}`, role: "img", "aria-label": etiqueta }, contenedor);
    return svg;
  }

  // Tooltip compartido dentro de la .figura
  function tooltip(contenedor) {
    const figura = contenedor.closest(".figura");
    let t = figura.querySelector(".tooltip");
    if (!t) { t = document.createElement("div"); t.className = "tooltip"; figura.appendChild(t); }
    return {
      mostrar(html, svg, xSvg, ySvg) {
        const caja = svg.getBoundingClientRect(), fig = figura.getBoundingClientRect();
        const vb = svg.viewBox.baseVal, k = caja.width / vb.width;
        t.innerHTML = html;
        t.style.left = (caja.left - fig.left + xSvg * k) + "px";
        t.style.top = (caja.top - fig.top + ySvg * (caja.height / vb.height)) + "px";
        t.classList.add("visible");
      },
      ocultar() { t.classList.remove("visible"); },
    };
  }
  function xDesdeEvento(svg, evento) {
    const caja = svg.getBoundingClientRect();
    return ((evento.clientX - caja.left) / caja.width) * svg.viewBox.baseVal.width;
  }
  function reticulaY(svg, y, valores, x0, x1, formato) {
    for (const v of valores) {
      el("line", { x1: x0, x2: x1, y1: y(v), y2: y(v), style: `stroke:${v === 0 ? "var(--eje)" : "var(--reticula)"}`, "stroke-width": 1 }, svg);
      texto(svg, x0 - 8, y(v) + 4, formato(v), { "text-anchor": "end" });
    }
  }
  function marcasSemestre(svg, x, fechas, y0) {
    const inicio = fechas[0], fin = fechas[fechas.length - 1];
    for (let a = inicio.getFullYear(); a <= fin.getFullYear(); a++) {
      for (const m of [0, 6]) {
        const f = new Date(a, m, 1);
        if (f < inicio || f > fin) continue;
        el("line", { x1: x(f), x2: x(f), y1: y0, y2: y0 + 5, style: "stroke:var(--eje)" }, svg);
        texto(svg, x(f), y0 + 19, `${I.meses()[m]} ${a}`, { "text-anchor": "middle" });
      }
    }
  }
  function pasoReticula(rango) { return rango > 0.5 ? 0.2 : rango > 0.25 ? 0.1 : 0.05; }

  // 1. Backtest: banda del 90 %, valor central y retornos reales
  function backtest(contenedor, serie) {
    const W = 960, H = 360, m = { t: 12, r: 14, b: 34, l: 52 };
    const svg = lienzo(contenedor, W, H, T("Retorno real a 5 días frente al rango proyectado del 90 %", "Actual 5-day return versus the projected 90% range"));
    const fechas = serie.fechas.map(fecha), n = fechas.length;
    const todos = serie.real.concat(serie.inferior, serie.superior);
    const paso = pasoReticula(Math.max(...todos) - Math.min(...todos));
    const yMin = Math.floor(Math.min(...todos) / paso) * paso, yMax = Math.ceil(Math.max(...todos) / paso) * paso;
    const x = escala(+fechas[0], +fechas[n - 1], m.l, W - m.r), y = escala(yMin, yMax, H - m.b, m.t);
    const xf = (f) => x(+f);
    const ticks = []; for (let v = yMin; v <= yMax + 1e-9; v += paso) ticks.push(+v.toFixed(4));
    reticulaY(svg, y, ticks, m.l, W - m.r, (v) => pct(v, 0));
    marcasSemestre(svg, xf, fechas, H - m.b);

    let d = "";
    for (let i = 0; i < n; i++) d += (i ? "L" : "M") + xf(fechas[i]).toFixed(1) + "," + y(serie.superior[i]).toFixed(1);
    for (let i = n - 1; i >= 0; i--) d += "L" + xf(fechas[i]).toFixed(1) + "," + y(serie.inferior[i]).toFixed(1);
    el("path", { d: d + "Z", style: "fill:var(--serie-banda)" }, svg);
    let dp = "";
    for (let i = 0; i < n; i++) dp += (i ? "L" : "M") + xf(fechas[i]).toFixed(1) + "," + y(serie.prediccion[i]).toFixed(1);
    el("path", { d: dp, fill: "none", style: "stroke:var(--serie-modelo)", "stroke-width": 1.6, "stroke-linejoin": "round" }, svg);

    const fuera = [];
    for (let i = 0; i < n; i++) {
      const dentro = serie.real[i] >= serie.inferior[i] && serie.real[i] <= serie.superior[i];
      if (!dentro) { fuera.push(i); continue; }
      el("circle", { cx: xf(fechas[i]), cy: y(serie.real[i]), r: 2.2, style: "fill:var(--real)", opacity: 0.5 }, svg);
    }
    for (const i of fuera) {
      el("circle", { cx: xf(fechas[i]), cy: y(serie.real[i]), r: 3.6, style: "fill:var(--fallo);stroke:#fff", "stroke-width": 1.2 }, svg);
    }

    // Capa de interacción: cruz + tooltip
    const cruz = el("line", { y1: m.t, y2: H - m.b, style: "stroke:var(--tinta)", "stroke-width": 1, opacity: 0 }, svg);
    const punto = el("circle", { r: 5, style: "fill:none;stroke:var(--tinta)", "stroke-width": 2, opacity: 0 }, svg);
    const tip = tooltip(contenedor);
    const capa = el("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent", tabindex: 0 }, svg);
    let actual = n - 1;
    function mostrar(i) {
      actual = i;
      const cx = xf(fechas[i]), cy = y(serie.real[i]);
      const dentro = serie.real[i] >= serie.inferior[i] && serie.real[i] <= serie.superior[i];
      cruz.setAttribute("x1", cx); cruz.setAttribute("x2", cx); cruz.setAttribute("opacity", 0.35);
      punto.setAttribute("cx", cx); punto.setAttribute("cy", cy); punto.setAttribute("opacity", 1);
      tip.mostrar(`<b>${fechaTexto(serie.fechas[i])}</b> → ${T("5 días después", "5 days later")}<br>${T("Real", "Actual")}: <b>${pctSigno(serie.real[i])}</b><br>` +
        `${T("Rango 90 %", "90% range")}: ${pctSigno(serie.inferior[i])} ${T("a", "to")} ${pctSigno(serie.superior[i])}<br>` +
        (dentro ? T("Dentro del rango", "Inside the range") : `<b>${T("Fuera del rango", "Outside the range")}</b>`), svg, cx, Math.min(cy, y(serie.superior[i])));
    }
    capa.addEventListener("mousemove", (e) => {
      const px = xDesdeEvento(svg, e);
      let i = Math.round(((px - m.l) / (W - m.l - m.r)) * (n - 1));
      mostrar(Math.max(0, Math.min(n - 1, i)));
    });
    capa.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") mostrar(Math.max(0, actual - 1));
      else if (e.key === "ArrowRight") mostrar(Math.min(n - 1, actual + 1));
      else return;
      e.preventDefault();
    });
    capa.addEventListener("focus", () => mostrar(actual));
    const salir = () => { tip.ocultar(); cruz.setAttribute("opacity", 0); punto.setAttribute("opacity", 0); };
    capa.addEventListener("mouseleave", salir);
    capa.addEventListener("blur", salir);
  }

  // 2. Línea de cobertura móvil con la meta
  function cobertura(contenedor, datos, meta) {
    const W = 560, H = 300, m = { t: 14, r: 14, b: 34, l: 48 };
    const svg = lienzo(contenedor, W, H, T("Cobertura móvil del rango del 90 %", "Rolling coverage of the 90% range"));
    const fechas = datos.fechas.map(fecha), v = datos.valor, n = v.length;
    const yMin = Math.min(0.5, Math.floor(Math.min(...v) * 10) / 10);
    const x = (f) => escala(+fechas[0], +fechas[n - 1], m.l, W - m.r)(+f), y = escala(yMin, 1, H - m.b, m.t);
    const ticks = []; for (let t = yMin; t <= 1.0001; t += 0.1) ticks.push(+t.toFixed(2));
    reticulaY(svg, y, ticks, m.l, W - m.r, (t) => pct(t, 0));
    marcasSemestre(svg, x, fechas, H - m.b);
    el("line", { x1: m.l, x2: W - m.r, y1: y(meta), y2: y(meta), style: "stroke:var(--tinta)", "stroke-width": 1.2, "stroke-dasharray": "5 4" }, svg);
    texto(svg, W - m.r, y(meta) - 6, T("meta 90 %", "90% target"), { "text-anchor": "end", style: "fill:var(--tinta);paint-order:stroke;stroke:#fff;stroke-width:4px" });
    let d = ""; for (let i = 0; i < n; i++) d += (i ? "L" : "M") + x(fechas[i]).toFixed(1) + "," + y(v[i]).toFixed(1);
    el("path", { d, fill: "none", style: "stroke:var(--serie-modelo)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    const iMin = v.indexOf(Math.min(...v));
    el("circle", { cx: x(fechas[iMin]), cy: y(v[iMin]), r: 4.5, style: "fill:var(--serie-modelo);stroke:#fff", "stroke-width": 2 }, svg);
    texto(svg, x(fechas[iMin]) + 8, y(v[iMin]) + 4, `${T("mínimo", "low")} ${pct(v[iMin], 0)}`, { style: "fill:var(--tinta);paint-order:stroke;stroke:#fff;stroke-width:4px" });

    const cruz = el("line", { y1: m.t, y2: H - m.b, style: "stroke:var(--tinta)", opacity: 0 }, svg);
    const punto = el("circle", { r: 4.5, style: "fill:var(--serie-modelo);stroke:#fff", "stroke-width": 2, opacity: 0 }, svg);
    const tip = tooltip(contenedor);
    const capa = el("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
    capa.addEventListener("mousemove", (e) => {
      const i = Math.max(0, Math.min(n - 1, Math.round(((xDesdeEvento(svg, e) - m.l) / (W - m.l - m.r)) * (n - 1))));
      const cx = x(fechas[i]);
      cruz.setAttribute("x1", cx); cruz.setAttribute("x2", cx); cruz.setAttribute("opacity", 0.3);
      punto.setAttribute("cx", cx); punto.setAttribute("cy", y(v[i])); punto.setAttribute("opacity", 1);
      tip.mostrar(`60 días hasta el <b>${fechaTexto(datos.fechas[i])}</b><br>Cobertura: <b>${pct(v[i], 0)}</b>`, svg, cx, y(v[i]));
    });
    capa.addEventListener("mouseleave", () => { tip.ocultar(); cruz.setAttribute("opacity", 0); punto.setAttribute("opacity", 0); });
  }

  // 3. Barras horizontales (una serie destacada, el resto en gris)
  function barras(contenedor, filas, formato) {
    const W = 560, fila = 46, m = { t: 6, r: 70, b: 8, l: 170 }, H = m.t + m.b + filas.length * fila;
    const svg = lienzo(contenedor, W, H, T("Comparación de errores", "Error comparison"));
    const max = Math.max(...filas.map((f) => f.valor)) * 1.05;
    const x = escala(0, max, m.l, W - m.r);
    el("line", { x1: m.l, x2: m.l, y1: m.t, y2: H - m.b, style: "stroke:var(--eje)" }, svg);
    filas.forEach((f, i) => {
      const yc = m.t + i * fila + fila / 2, alto = 22, ancho = x(f.valor) - m.l, r = Math.min(4, ancho);
      const y0 = yc - alto / 2;
      const g = el("g", {}, svg);
      el("path", { d: `M${m.l},${y0}H${m.l + ancho - r}Q${m.l + ancho},${y0} ${m.l + ancho},${y0 + r}V${y0 + alto - r}Q${m.l + ancho},${y0 + alto} ${m.l + ancho - r},${y0 + alto}H${m.l}Z`,
        style: `fill:${f.destacado ? "var(--serie-modelo)" : "var(--serie-ref)"}` }, g);
      texto(g, m.l - 10, yc + 4, f.etiqueta, { "text-anchor": "end", style: `fill:var(--tinta);font-weight:${f.destacado ? 600 : 400}` });
      texto(g, m.l + ancho + 8, yc + 4, formato(f.valor), { style: "fill:var(--tinta)" });
      el("title", {}, g).textContent = `${f.etiqueta}: ${formato(f.valor)}`;
    });
  }

  // 4. Histograma de errores con percentiles 5 y 95
  function histograma(contenedor, hist, p05, p95) {
    const W = 560, H = 300, m = { t: 26, r: 14, b: 34, l: 40 };
    const svg = lienzo(contenedor, W, H, T("Distribución de los errores de pronóstico", "Distribution of forecast errors"));
    const b = hist.bordes_pct, c = hist.conteos, max = Math.max(...c);
    const x = escala(b[0], b[b.length - 1], m.l, W - m.r), y = escala(0, max * 1.08, H - m.b, m.t);
    const paso = (b[b.length - 1] - b[0]) > 40 ? 10 : 5;
    for (let v = Math.ceil(b[0] / paso) * paso; v <= b[b.length - 1]; v += paso) {
      el("line", { x1: x(v), x2: x(v), y1: H - m.b, y2: H - m.b + 5, style: "stroke:var(--eje)" }, svg);
      texto(svg, x(v), H - m.b + 19, (v > 0 ? "+" : "") + String(v).replace("-", "−"), { "text-anchor": "middle" });
    }
    c.forEach((cuenta, i) => {
      if (!cuenta) return;
      const x0 = x(b[i]) + 1, ancho = Math.max(1, x(b[i + 1]) - x(b[i]) - 2), alto = H - m.b - y(cuenta), r = Math.min(3, alto / 2);
      const g = el("g", {}, svg);
      el("path", { d: `M${x0},${H - m.b}V${y(cuenta) + r}Q${x0},${y(cuenta)} ${x0 + r},${y(cuenta)}H${x0 + ancho - r}Q${x0 + ancho},${y(cuenta)} ${x0 + ancho},${y(cuenta) + r}V${H - m.b}Z`,
        style: "fill:var(--serie-modelo)" }, g);
      el("title", {}, g).textContent = T(`Error entre ${I.num(b[i])} y ${I.num(b[i + 1])} puntos: ${cuenta} días`, `Error between ${I.num(b[i])} and ${I.num(b[i + 1])} points: ${cuenta} days`);
    });
    el("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, style: "stroke:var(--eje)" }, svg);
    for (const [v, nombre] of [[p05 * 100, "P5"], [p95 * 100, "P95"]]) {
      el("line", { x1: x(v), x2: x(v), y1: m.t - 4, y2: H - m.b, style: "stroke:var(--tinta)", "stroke-width": 1.2, "stroke-dasharray": "4 3" }, svg);
      texto(svg, x(v), m.t - 10, `${nombre} ${(v > 0 ? "+" : "") + I.num(v)}`, { "text-anchor": "middle", style: "fill:var(--tinta)" });
    }
    texto(svg, W - m.r, H - 2, T("puntos porcentuales", "percentage points"), { "text-anchor": "end" });
  }

  // 5. Gráfica de puntos: cobertura por régimen frente a la meta
  function puntos(contenedor, grupos, meta) {
    const W = 560, fila = 58, m = { t: 30, r: 24, b: 30, l: 120 }, H = m.t + m.b + grupos.length * fila;
    const svg = lienzo(contenedor, W, H, T("Cobertura del rango por régimen de volatilidad", "Range coverage by volatility regime"));
    const lo = Math.min(0.75, Math.floor(Math.min(...grupos.map((g) => g.valor)) * 20) / 20);
    const x = escala(lo, 1, m.l, W - m.r);
    for (let t = lo; t <= 1.0001; t += 0.05) {
      el("line", { x1: x(t), x2: x(t), y1: m.t - 6, y2: H - m.b, style: "stroke:var(--reticula)" }, svg);
      texto(svg, x(t), H - m.b + 18, pct(t, 0), { "text-anchor": "middle" });
    }
    el("line", { x1: x(meta), x2: x(meta), y1: m.t - 14, y2: H - m.b, style: "stroke:var(--tinta)", "stroke-width": 1.2, "stroke-dasharray": "5 4" }, svg);
    texto(svg, x(meta), m.t - 18, T("meta 90 %", "90% target"), { "text-anchor": "middle", style: "fill:var(--tinta)" });
    grupos.forEach((g, i) => {
      const yc = m.t + i * fila + fila / 2, grupo = el("g", {}, svg);
      texto(grupo, m.l - 12, yc - 2, g.etiqueta, { "text-anchor": "end", style: "fill:var(--tinta);font-weight:600" });
      texto(grupo, m.l - 12, yc + 14, g.detalle, { "text-anchor": "end", style: "font-size:11px" });
      el("line", { x1: x(Math.min(g.valor, meta)), x2: x(Math.max(g.valor, meta)), y1: yc, y2: yc, style: "stroke:var(--serie-modelo)", "stroke-width": 2, opacity: 0.35 }, grupo);
      el("circle", { cx: x(g.valor), cy: yc, r: 7, style: "fill:var(--serie-modelo);stroke:#fff", "stroke-width": 2 }, grupo);
      texto(grupo, x(g.valor) + (g.valor < meta ? -12 : 12), yc + 4, pct(g.valor, 1), { "text-anchor": g.valor < meta ? "end" : "start", style: "fill:var(--tinta);font-weight:600" });
      el("title", {}, grupo).textContent = `${g.etiqueta}: ${T("cobertura", "coverage")} ${pct(g.valor, 1)}`;
    });
  }

  // 6. Pesos de las variables (barras divergentes alrededor de 0)
  function pesos(contenedor, filas) {
    const W = 960, fila = 40, m = { t: 8, r: 80, b: 28, l: 380 }, H = m.t + m.b + filas.length * fila;
    const svg = lienzo(contenedor, W, H, T("Peso de cada variable en el modelo", "Weight of each variable in the model"));
    const max = Math.max(...filas.map((f) => Math.abs(f.valor))) * 1.15;
    const x = escala(-max, max, m.l, W - m.r);
    for (const v of [-max / 1.15, 0, max / 1.15]) {
      el("line", { x1: x(v), x2: x(v), y1: m.t, y2: H - m.b, style: `stroke:${v === 0 ? "var(--eje)" : "var(--reticula)"}` }, svg);
      texto(svg, x(v), H - m.b + 18, (v === 0 ? "0" : pctSigno(v, 2)), { "text-anchor": "middle" });
    }
    filas.forEach((f, i) => {
      const yc = m.t + i * fila + fila / 2, x0 = x(0), x1 = x(f.valor), g = el("g", {}, svg);
      const izq = Math.min(x0, x1), ancho = Math.abs(x1 - x0), alto = 18;
      el("rect", { x: izq, y: yc - alto / 2, width: Math.max(ancho, 1), height: alto, rx: 3, style: "fill:var(--serie-modelo)" }, g);
      texto(g, m.l - 14 - (m.l - x(-max)), yc + 4, f.nombre, { "text-anchor": "end", style: "fill:var(--tinta)" });
      texto(g, f.valor >= 0 ? x1 + 8 : x1 - 8, yc + 4, pctSigno(f.valor, 2), { "text-anchor": f.valor >= 0 ? "start" : "end", style: "fill:var(--tinta)" });
      el("title", {}, g).textContent = `${f.nombre}: ${pctSigno(f.valor, 2)} ${T("por cada desviación estándar", "per standard deviation")}`;
    });
  }

  // 7. Esquema del walk-forward
  function walkForward(contenedor, r) {
    const W = 960, H = 250, m = { t: 34, r: 16, b: 36, l: 92 };
    const svg = lienzo(contenedor, W, H, T("Esquema de la validación walk-forward", "Walk-forward validation schematic"));
    const x = escala(0, 1, m.l, W - m.r);
    const R = T("Ronda", "Round");
    const rondas = [{ n: `${R} 1`, f: 0.70 }, { n: `${R} 2`, f: 0.735 }, { n: `${R} 3`, f: 0.77 }, { n: "…", f: null }, { n: `${R} ${r.reentrenamientos}`, f: 0.955 }];
    const defs = el("defs", {}, svg);
    const pat = el("pattern", { id: "rayas", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    el("rect", { width: 6, height: 6, fill: "#eceef2" }, pat);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: "#9aa1ad", "stroke-width": 2 }, pat);
    const fila = (H - m.t - m.b) / rondas.length, gap = 0.012, prueba = 0.035;
    rondas.forEach((rd, i) => {
      const yc = m.t + i * fila + fila / 2, alto = 18;
      texto(svg, m.l - 12, yc + 4, rd.n, { "text-anchor": "end", style: "fill:var(--tinta)" });
      if (rd.f === null) { texto(svg, x(0.85), yc + 4, T(`· · ·  se repite ${r.reentrenamientos} veces  · · ·`, `· · ·  repeated ${r.reentrenamientos} times  · · ·`), { "text-anchor": "middle" }); return; }
      el("rect", { x: x(0), y: yc - alto / 2, width: x(1) - x(0), height: alto, rx: 4, fill: "#f1f2f5" }, svg);
      el("rect", { x: x(0), y: yc - alto / 2, width: x(rd.f) - x(0), height: alto, rx: 4, style: "fill:var(--lente)" }, svg);
      el("rect", { x: x(rd.f), y: yc - alto / 2, width: x(rd.f + gap) - x(rd.f), height: alto, fill: "url(#rayas)" }, svg);
      el("rect", { x: x(rd.f + gap), y: yc - alto / 2, width: x(Math.min(1, rd.f + gap + prueba)) - x(rd.f + gap), height: alto, rx: 3, style: "fill:var(--ambar)" }, svg);
    });
    texto(svg, x(0), H - 12, r.desde, { "text-anchor": "start" });
    texto(svg, x(0.7), H - 12, `${T("inicio de la prueba", "test starts")} · ${r.prueba_desde}`, { "text-anchor": "middle" });
    texto(svg, x(1), H - 12, r.hasta, { "text-anchor": "end" });
    const ley = [["var(--lente)", T("Entrena con toda la historia disponible", "Trains on all history so far")], ["url(#rayas)", T("4 días de separación", "4-day gap")], ["var(--ambar)", T("Pronostica 20 días", "Forecasts 20 days")]];
    let lx = m.l;
    ley.forEach(([color, etiqueta]) => {
      el("rect", { x: lx, y: 6, width: 14, height: 12, rx: 2, style: `fill:${color}`, fill: color }, svg);
      texto(svg, lx + 20, 16, etiqueta, { style: "fill:var(--tinta)" });
      lx += 30 + etiqueta.length * 6.6;
    });
    texto(svg, W - m.r, 16, T("esquema, no a escala", "schematic, not to scale"), { "text-anchor": "end", style: "font-style:italic" });
  }

  // 8. Minigráfica (seguimiento): sin ejes, color según el signo del periodo
  function sparkline(contenedor, valores, sube) {
    const W = 96, H = 34, n = valores.length;
    const svg = lienzo(contenedor, W, H, "Tendencia reciente");
    svg.removeAttribute("role"); svg.removeAttribute("aria-label"); svg.setAttribute("aria-hidden", "true");
    const lo = Math.min(...valores), hi = Math.max(...valores);
    const x = escala(0, n - 1, 1, W - 1), y = escala(lo, hi, H - 3, 3);
    let d = "";
    valores.forEach((v, i) => { d += (i ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); });
    const color = sube ? "var(--sube)" : "var(--baja)";
    el("path", { d: d + `L${x(n - 1)},${H}L${x(0)},${H}Z`, style: `fill:${sube ? "var(--sube-lavado)" : "var(--baja-lavado)"}` }, svg);
    el("path", { d, fill: "none", style: `stroke:${color}`, "stroke-width": 1.5, "stroke-linejoin": "round" }, svg);
    el("circle", { cx: x(n - 1), cy: y(valores[n - 1]), r: 2.4, style: `fill:${color}` }, svg);
  }

  // 8b. Minigráfica de área a todo el ancho de una tarjeta, con línea punteada en el valor inicial
  let idDegradado = 0;
  function sparkArea(contenedor, valores, tono) {
    const W = 200, H = 46, n = valores.length;
    const svg = lienzo(contenedor, W, H, "");
    svg.removeAttribute("role"); svg.removeAttribute("aria-label"); svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("preserveAspectRatio", "none");
    const lo = Math.min(...valores), hi = Math.max(...valores);
    const x = escala(0, n - 1, 0, W), y = escala(lo, hi, H - 4, 6);
    const color = { sube: "var(--sube)", baja: "var(--baja)", neutro: "var(--serie-modelo)" }[tono];
    const id = "deg-" + (++idDegradado);
    const grad = el("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 }, el("defs", {}, svg));
    el("stop", { offset: "0", style: `stop-color:${color};stop-opacity:.28` }, grad);
    el("stop", { offset: "1", style: `stop-color:${color};stop-opacity:0` }, grad);
    let d = "";
    valores.forEach((v, i) => { d += (i ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); });
    el("path", { d: d + `L${W},${H}L0,${H}Z`, fill: `url(#${id})` }, svg);
    el("line", { x1: 0, x2: W, y1: y(valores[0]), y2: y(valores[0]), style: "stroke:var(--gris)", "stroke-width": 1,
      "stroke-dasharray": "1.5 3", opacity: .7, "vector-effect": "non-scaling-stroke" }, svg);
    el("path", { d, fill: "none", style: `stroke:${color}`, "stroke-width": 1.6, "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }, svg);
  }

  // 9. Precio de cierre con cruz y tooltip (ficha de la acción)
  function precio(contenedor, serie, formato) {
    const W = 760, H = 260, m = { t: 14, r: 60, b: 28, l: 8 };
    const svg = lienzo(contenedor, W, H, T("Precio de cierre en el periodo elegido", "Closing price over the selected period"));
    const fechas = serie.fechas.map(fecha), v = serie.valores, n = v.length;
    const sube = v[n - 1] >= v[0], color = sube ? "var(--sube)" : "var(--baja)";
    const lo = Math.min(...v), hi = Math.max(...v), rango = hi - lo || hi * 0.02;
    const bruto = rango / 4, pot = Math.pow(10, Math.floor(Math.log10(bruto)));
    const paso = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((s) => s >= bruto);
    const y0 = Math.floor(lo / paso) * paso, y1 = Math.ceil(hi / paso) * paso;
    const x = escala(0, n - 1, m.l, W - m.r), y = escala(y0, y1, H - m.b, m.t);
    for (let t = y0; t <= y1 + 1e-9; t += paso) {
      el("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), style: "stroke:var(--reticula)" }, svg);
      texto(svg, W - m.r + 8, y(t) + 4, formato(t), {});
    }
    // Referencia punteada: el precio al inicio del periodo
    el("line", { x1: m.l, x2: W - m.r, y1: y(v[0]), y2: y(v[0]), style: "stroke:var(--eje)", "stroke-dasharray": "2 4" }, svg);
    for (let k = 0; k < 5; k++) {
      const i = Math.round((k / 4) * (n - 1)), f = fechas[i];
      texto(svg, x(i), H - 8, (I.lang === "en" ? `${I.meses()[f.getMonth()]} ${f.getDate()}` : `${f.getDate()} ${I.meses()[f.getMonth()]}`), { "text-anchor": k === 0 ? "start" : k === 4 ? "end" : "middle" });
    }
    let d = "";
    v.forEach((p, i) => { d += (i ? "L" : "M") + x(i).toFixed(1) + "," + y(p).toFixed(1); });
    el("path", { d: d + `L${x(n - 1)},${H - m.b}L${x(0)},${H - m.b}Z`, style: `fill:${sube ? "var(--sube-lavado)" : "var(--baja-lavado)"}` }, svg);
    el("path", { d, fill: "none", style: `stroke:${color}`, "stroke-width": 2, "stroke-linejoin": "round" }, svg);

    const tip = tooltip(contenedor);
    const guia = el("line", { y1: m.t, y2: H - m.b, style: "stroke:var(--eje)", visibility: "hidden" }, svg);
    const punto = el("circle", { r: 4.5, style: `fill:${color};stroke:#fff`, "stroke-width": 2, visibility: "hidden" }, svg);
    const zona = el("rect", { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: "transparent", tabindex: 0,
      "aria-label": T("Recorra el precio con el mouse o con las flechas", "Explore the price with the mouse or arrow keys") }, svg);
    let actual = n - 1;
    function mostrar(i) {
      actual = Math.max(0, Math.min(n - 1, i));
      const px = x(actual), py = y(v[actual]);
      guia.setAttribute("x1", px); guia.setAttribute("x2", px); guia.setAttribute("visibility", "visible");
      punto.setAttribute("cx", px); punto.setAttribute("cy", py); punto.setAttribute("visibility", "visible");
      tip.mostrar(`<b>${formato(v[actual])}</b> · ${fechaTexto(serie.fechas[actual])}<br>${pctSigno(v[actual] / v[0] - 1, 2)} ${T("desde el inicio del periodo", "since the start of the period")}`, svg, px, py);
    }
    function ocultar() { guia.setAttribute("visibility", "hidden"); punto.setAttribute("visibility", "hidden"); tip.ocultar(); }
    zona.addEventListener("mousemove", (e) => mostrar(Math.round((xDesdeEvento(svg, e) - m.l) / (W - m.l - m.r) * (n - 1))));
    zona.addEventListener("mouseleave", ocultar);
    zona.addEventListener("blur", ocultar);
    zona.addEventListener("focus", () => mostrar(actual));
    zona.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); mostrar(actual + (e.key === "ArrowRight" ? 1 : -1)); }
    });
  }

  window.MLGraficas = { backtest, cobertura, barras, histograma, puntos, pesos, walkForward, sparkline, sparkArea, precio, pct, pctSigno, fechaTexto };
})();

// Héroe: un tramo real del backtest (rango del 90 % proyectado, valor central y retorno real)
// con una lupa que sigue al mouse, se ajusta al día más cercano y muestra su resultado.
// Es decorativo (aria-hidden): la gráfica completa y accesible está en "Análisis del error".
(function () {
  "use strict";
  const lienzo = document.getElementById("lente-heroe");
  const heroe = lienzo && lienzo.closest(".heroe");
  const D = window.MARKETLENS, I = window.ML_IDIOMA;
  if (!lienzo || !heroe || !D || !I || !lienzo.getContext) return;
  const x = lienzo.getContext("2d");
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  const DIAS = 150;                      // tramo más reciente del backtest
  const NOMBRES = { ecopetrol: "Ecopetrol", bancolombia: "Bancolombia" };
  const C = { menta: "#9fe8c8", banda: "rgba(159, 232, 200, .11)", borde: "rgba(159, 232, 200, .38)",
    punto: "rgba(214, 224, 220, .72)", fallo: "#ff7a45", reticula: "rgba(142, 133, 240, .16)",
    gris: "#8d9a95", fondo: "#07090b", caja: "rgba(13, 17, 20, .94)" };

  let activo = "ecopetrol", s = null;   // tramo de la serie
  let W = 0, H = 0, r = 1, area = null, esc = null;
  let revelado = quieto.matches ? 1 : 0, inicio = 0;   // la entrada dura 1,2 s
  let lupaX = null, objetivo = null, puntero = false, ultimoMovimiento = 0, barrido = 1, cuadro = 0, visible = true;

  function cargar() {
    const serie = D.activos[activo].analisis.serie, n = serie.fechas.length, desde = Math.max(0, n - DIAS);
    const corta = (k) => serie[k].slice(desde);
    s = { fechas: corta("fechas"), real: corta("real"), pred: corta("prediccion"), inf: corta("inferior"), sup: corta("superior") };
    s.dentro = s.real.map((v, i) => v >= s.inf[i] && v <= s.sup[i]);
    s.n = s.fechas.length;
    s.aciertos = s.dentro.filter(Boolean).length;
    escalar();
  }

  function escalar() {
    if (!s || !W) return;
    const angosto = W / r < 760;
    area = angosto
      ? { x0: W * 0.05, x1: W - 44 * r, y0: 34 * r, y1: 186 * r }
      : { x0: W * 0.62, x1: W * 0.955, y0: H * 0.17, y1: H * 0.66 };
    const todos = s.inf.concat(s.sup, s.real);
    const lo = Math.min(...todos), hi = Math.max(...todos), pad = (hi - lo) * 0.08;
    esc = {
      x: (i) => area.x0 + (i / (s.n - 1)) * (area.x1 - area.x0),
      y: (v) => area.y1 - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * (area.y1 - area.y0),
      i: (px) => Math.max(0, Math.min(s.n - 1, Math.round(((px - area.x0) / (area.x1 - area.x0)) * (s.n - 1)))),
      lo, hi,
    };
    if (lupaX === null) lupaX = esc.x(s.n - 1);
    objetivo = objetivo === null ? s.n - 1 : Math.min(objetivo, s.n - 1);
  }

  function medir() {
    r = Math.min(window.devicePixelRatio || 1, 2);
    W = lienzo.width = Math.round(lienzo.clientWidth * r);
    H = lienzo.height = Math.round(lienzo.clientHeight * r);
    escalar();
    dibujar();
  }

  // ---------------------------------------------------------------- escena
  function escena(hasta, conEtiquetas = true) {
    const { x: X, y: Y } = esc;
    // Retícula: -10 %, 0 %, +10 % si caben
    x.lineWidth = r;
    x.font = `500 ${10 * r}px 'IBM Plex Mono', monospace`;
    x.textAlign = "left";
    for (const v of [-0.1, 0, 0.1]) {
      if (v < esc.lo || v > esc.hi) continue;
      x.strokeStyle = v === 0 ? "rgba(142, 133, 240, .32)" : C.reticula;
      x.beginPath(); x.moveTo(area.x0, Y(v)); x.lineTo(area.x1, Y(v)); x.stroke();
      if (!conEtiquetas) continue;
      x.fillStyle = C.gris;
      x.fillText(I.pctSigno(v, 0).replace("+0", "0"), area.x1 + 6 * r, Y(v) + 3.5 * r);
    }
    const ultimo = Math.max(1, Math.floor(hasta));
    // Banda del 90 %
    x.beginPath();
    for (let i = 0; i <= ultimo; i++) x.lineTo(X(i), Y(s.sup[i]));
    for (let i = ultimo; i >= 0; i--) x.lineTo(X(i), Y(s.inf[i]));
    x.closePath(); x.fillStyle = C.banda; x.fill();
    for (const k of ["sup", "inf"]) {
      x.beginPath();
      for (let i = 0; i <= ultimo; i++) x.lineTo(X(i), Y(s[k][i]));
      x.strokeStyle = C.borde; x.lineWidth = r; x.stroke();
    }
    // Valor central
    x.beginPath();
    for (let i = 0; i <= ultimo; i++) x.lineTo(X(i), Y(s.pred[i]));
    x.strokeStyle = C.menta; x.lineWidth = 1.6 * r; x.stroke();
    // Retorno real: gris dentro, naranja fuera
    for (let i = 0; i <= ultimo; i++) {
      x.beginPath();
      x.arc(X(i), Y(s.real[i]), (s.dentro[i] ? 2 : 3.1) * r, 0, 6.2832);
      x.fillStyle = s.dentro[i] ? C.punto : C.fallo;
      x.fill();
    }
  }

  function rotulo() {
    x.font = `500 ${10.5 * r}px 'IBM Plex Mono', monospace`;
    x.textAlign = "left";
    x.fillStyle = C.gris;
    const corto = W / r < 760;
    const t = corto ? `${NOMBRES[activo].toUpperCase()} · ${I.T(`${s.n} DÍAS`, `${s.n} DAYS`)}`
      : I.T(`${NOMBRES[activo].toUpperCase()} · ÚLTIMOS ${s.n} DÍAS DEL BACKTEST`, `${NOMBRES[activo].toUpperCase()} · LAST ${s.n} BACKTEST DAYS`);
    x.fillText(t, area.x0, area.y0 - 16 * r);
    x.textAlign = "right";
    x.fillStyle = C.menta;
    x.fillText(I.T(`ACERTÓ ${s.aciertos} DE ${s.n}`, `${s.aciertos} OF ${s.n} INSIDE`), Math.min(area.x1 + 36 * r, W - 4 * r), area.y0 - 16 * r);
  }

  function lupa() {
    const i = Math.abs(esc.x(Math.round(objetivo)) - lupaX) < 1.5 * r ? Math.round(objetivo) : esc.i(lupaX), cx = esc.x(i), cy = esc.y(s.real[i]), R = (W / r < 760 ? 44 : 62) * r, k = 1.9;
    // Guía vertical del día
    x.strokeStyle = "rgba(238, 242, 240, .18)"; x.lineWidth = r;
    x.beginPath(); x.moveTo(cx, area.y0); x.lineTo(cx, area.y1); x.stroke();
    // Interior ampliado
    x.save();
    x.beginPath(); x.arc(cx, cy, R, 0, 6.2832); x.clip();
    x.fillStyle = C.fondo; x.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    x.translate(cx, cy); x.scale(k, k); x.translate(-cx, -cy);
    escena(s.n - 1, false);
    x.restore();
    // Aro de la lupa y mango
    const color = s.dentro[i] ? C.menta : C.fallo;
    x.strokeStyle = color; x.lineWidth = 2 * r;
    x.beginPath(); x.arc(cx, cy, R, 0, 6.2832); x.stroke();
    x.lineWidth = 4 * r; x.lineCap = "round";
    x.beginPath(); x.moveTo(cx + R * 0.72, cy + R * 0.72); x.lineTo(cx + R * 1.08, cy + R * 1.08); x.stroke();
    x.lineCap = "butt";
    ficha(i, cx, cy, R, color);
  }

  function ficha(i, cx, cy, R, color) {
    const lineas = [
      [I.fechaTexto(s.fechas[i]) + I.T(" → 5 días", " → 5 days"), C.gris, 500],
      [`${I.T("Real", "Actual")}  ${I.pctSigno(s.real[i])}`, "#ffffff", 700],
      [`${I.T("Rango 90 %", "90% range")}  ${I.pctSigno(s.inf[i])} ${I.T("a", "to")} ${I.pctSigno(s.sup[i])}`, "#d6e0dc", 500],
      [s.dentro[i] ? I.T("✓ Dentro del rango", "✓ Inside the range") : I.T("✕ Fuera del rango", "✕ Outside the range"), color, 600],
    ];
    const tam = 12 * r, alto = tam * 1.55, pad = 10 * r;
    x.font = `600 ${tam}px 'IBM Plex Sans', sans-serif`;
    const ancho = Math.max(...lineas.map(([t]) => x.measureText(t).width)) + 2 * pad;
    const altoCaja = lineas.length * alto + pad * 1.2;
    let bx = cx + R + 14 * r;
    if (bx + ancho > W - 8 * r) bx = cx - R - 14 * r - ancho;
    // La ficha se queda dentro de la zona de la gráfica para no tapar el texto del héroe
    let by = Math.max(area.y0 - 12 * r, Math.min(area.y1 + 12 * r - altoCaja, cy - altoCaja / 2));
    x.fillStyle = C.caja; x.strokeStyle = "rgba(255, 255, 255, .12)"; x.lineWidth = r;
    x.beginPath(); x.roundRect ? x.roundRect(bx, by, ancho, altoCaja, 8 * r) : x.rect(bx, by, ancho, altoCaja); x.fill(); x.stroke();
    x.textAlign = "left";
    lineas.forEach(([t, col, peso], k) => {
      x.font = `${peso} ${tam}px 'IBM Plex Sans', sans-serif`;
      x.fillStyle = col;
      x.fillText(t, bx + pad, by + pad + tam + k * alto - 2 * r);
    });
  }

  function dibujar() {
    if (!s || !area) return;
    x.clearRect(0, 0, W, H);
    rotulo();
    escena(revelado * (s.n - 1));
    if (revelado >= 1) lupa();
  }

  // ---------------------------------------------------------------- movimiento
  function paso(t) {
    cuadro = 0;
    if (!visible || document.hidden) return;
    let sigue = false;
    if (revelado < 1) { if (!inicio) inicio = t; revelado = Math.min(1, (t - inicio) / 1200); sigue = true; }
    // Sin puntero un rato: la lupa recorre el tramo sola (salvo movimiento reducido)
    if (!puntero && !quieto.matches && t - ultimoMovimiento > 3500 && revelado >= 1) {
      objetivo += barrido * 0.3;
      if (objetivo >= s.n - 1 || objetivo <= 0) { barrido *= -1; objetivo = Math.max(0, Math.min(s.n - 1, objetivo)); }
      sigue = true;
    }
    const meta = esc.x(Math.round(objetivo));
    const d = meta - lupaX;
    if (Math.abs(d) > 0.5 * r) { lupaX += quieto.matches ? d : d * 0.35; sigue = true; } else lupaX = meta;
    dibujar();
    if (sigue || !quieto.matches) cuadro = requestAnimationFrame(paso);
  }
  function seguir() { if (!cuadro) cuadro = requestAnimationFrame(paso); }

  heroe.addEventListener("pointermove", (e) => {
    if (!area) return;
    const caja = lienzo.getBoundingClientRect();
    const px = (e.clientX - caja.left) * r, py = (e.clientY - caja.top) * r;
    const dentro = px >= area.x0 - 30 * r && px <= area.x1 + 30 * r && py >= area.y0 - 60 * r && py <= area.y1 + 60 * r;
    puntero = dentro;
    ultimoMovimiento = performance.now();
    if (dentro) {
      // El día más cercano al puntero en ambas direcciones, para poder apuntar a un punto exacto
      const c = esc.i(px), radio = Math.max(2, Math.round(s.n * 18 * r / (area.x1 - area.x0)));
      let mejor = c, dist = Infinity;
      for (let i = Math.max(0, c - radio); i <= Math.min(s.n - 1, c + radio); i++) {
        const d = (esc.x(i) - px) ** 2 + (esc.y(s.real[i]) - py) ** 2;
        if (d < dist) { dist = d; mejor = i; }
      }
      objetivo = mejor;
    }
    seguir();
  });
  heroe.addEventListener("pointerleave", () => { puntero = false; ultimoMovimiento = performance.now(); });

  new ResizeObserver(medir).observe(lienzo);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) seguir(); }).observe(lienzo);
  }
  document.addEventListener("visibilitychange", seguir);
  document.addEventListener("idioma", dibujar);
  document.addEventListener("activo", (e) => { if (D.activos[e.detail]) { activo = e.detail; objetivo = null; lupaX = null; cargar(); dibujar(); seguir(); } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(dibujar);
  cargar();
  medir();
  seguir();
})();

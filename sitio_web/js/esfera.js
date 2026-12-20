// Esfera del héroe: cada punto es una proyección real del backtest (Ecopetrol y Bancolombia).
// Menta = el resultado cayó dentro del rango del 90 %; violeta = quedó fuera.
// Es decorativa (aria-hidden): sin JavaScript el héroe se ve completo sin ella.
(function () {
  "use strict";
  const lienzo = document.getElementById("esfera");
  const D = window.MARKETLENS;
  if (!lienzo || !D || !lienzo.getContext) return;
  const x = lienzo.getContext("2d");
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");

  // Resultados del backtest: true si el real quedó dentro del rango
  const dentro = [];
  Object.values(D.activos).forEach((a) => {
    const s = a.analisis.serie;
    s.real.forEach((r, i) => dentro.push(r >= s.inferior[i] && r <= s.superior[i]));
  });
  const n = dentro.length;
  // Puntos repartidos en la esfera con la espiral de Fibonacci
  const puntos = dentro.map((ok, i) => {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), t = i * 2.399963;
    return [Math.cos(t) * r, y, Math.sin(t) * r, ok];
  });

  let W = 0, H = 0, ratio = 1, angulo = 0.6, visible = true, cuadro = 0;
  function medir() {
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    W = lienzo.width = Math.round(lienzo.clientWidth * ratio);
    H = lienzo.height = Math.round(lienzo.clientHeight * ratio);
    dibujar();
  }
  function dibujar() {
    x.clearRect(0, 0, W, H);
    const angosto = W / ratio < 760;
    // En pantallas angostas la esfera va arriba, en el espacio que el CSS reserva sobre el texto
    const R = angosto ? Math.min(W * 0.24, 88 * ratio) : Math.min(W, H) * 0.40;
    const cx = angosto ? W * 0.5 : W * 0.76, cy = angosto ? R + 22 * ratio : H * 0.5;
    const s = Math.sin(angulo), c = Math.cos(angulo);
    // Atrás primero, para que los puntos cercanos queden encima
    const proy = puntos.map(([px, py, pz, ok]) => [px * c - pz * s, py, px * s + pz * c, ok]).sort((a, b) => a[2] - b[2]);
    for (const [X, Y, Z, ok] of proy) {
      const d = (Z + 1) / 2;                 // 0 atrás, 1 adelante
      x.globalAlpha = 0.18 + 0.82 * d;
      x.fillStyle = ok ? "#9fe8c8" : "#8e85f0";
      x.beginPath();
      x.arc(cx + X * R, cy + Y * R * 0.98, (0.8 + (ok ? 1.5 : 2.1) * d) * ratio, 0, 6.2832);
      x.fill();
    }
    x.globalAlpha = 1;
  }
  function animar() {
    cuadro = 0;
    if (!visible || quieto.matches || document.hidden) return;
    angulo += 0.0022;
    dibujar();
    cuadro = requestAnimationFrame(animar);
  }
  function seguir() { if (!cuadro) cuadro = requestAnimationFrame(animar); }

  new ResizeObserver(medir).observe(lienzo);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) seguir(); }).observe(lienzo);
  }
  document.addEventListener("visibilitychange", seguir);
  quieto.addEventListener?.("change", () => { dibujar(); seguir(); });
  medir();
  seguir();
})();

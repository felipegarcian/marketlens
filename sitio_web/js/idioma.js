// Idioma de MarketLens (español / inglés) en una sola página.
// El HTML trae el español; cada elemento traducible lleva su versión en data-en
// (y data-en-alt, data-en-aria-label, data-en-placeholder, data-en-title, data-en-src para atributos).
// Orden de preferencia: ?lang=en|es, la última elección guardada y, si no hay, español.
(function () {
  "use strict";
  const CLAVE = "marketlens-idioma";
  const ATRIBUTOS = ["alt", "aria-label", "placeholder", "title", "src"];
  const MESES = {
    es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
    en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  };

  function inicial() {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "en" || q === "es") {
      // Quien llega con ?lang=en sigue en inglés al pasar a las otras páginas
      try { localStorage.setItem(CLAVE, q); } catch (e) { /* sin almacenamiento */ }
      return q;
    }
    try { const g = localStorage.getItem(CLAVE); if (g === "en" || g === "es") return g; } catch (e) { /* sin almacenamiento */ }
    return "es"; // el sitio es en español; la versión en inglés se comparte con ?lang=en
  }

  const I = {
    lang: inicial(),
    T(es, en) { return I.lang === "en" ? en : es; },
    meses() { return MESES[I.lang]; },
    // Número con separador decimal del idioma: 3,9 (es) / 3.9 (en)
    num(v, d = 1) { const s = v.toFixed(d).replace("-", "−"); return I.lang === "en" ? s : s.replace(".", ","); },
    // Porcentaje: "3,9 %" (es) / "3.9%" (en)
    pct(v, d = 1) { return I.num(v * 100, d) + (I.lang === "en" ? "%" : " %"); },
    pctSigno(v, d = 1) { return (v >= 0 ? "+" : "") + I.pct(v, d); },
    // Números grandes y precios con el formato local
    local(v, d = 2) { return v.toLocaleString(I.lang === "en" ? "en-US" : "es-CO", { minimumFractionDigits: d, maximumFractionDigits: d }); },
    fechaTexto(s) {
      const [a, m, d] = s.split("-").map(Number);
      return I.lang === "en" ? `${MESES.en[m - 1]} ${d}, ${a}` : `${d} ${MESES.es[m - 1]} ${a}`;
    },

    aplicar() {
      document.documentElement.lang = I.lang;
      document.querySelectorAll("[data-en]").forEach((n) => {
        if (n.dataset.es === undefined) n.dataset.es = n.innerHTML;
        n.innerHTML = I.lang === "en" ? n.dataset.en : n.dataset.es;
      });
      ATRIBUTOS.forEach((a) => {
        document.querySelectorAll(`[data-en-${a}]`).forEach((n) => {
          const guardado = `es${a.replace(/(^|-)([a-z])/g, (_, __, c) => c.toUpperCase())}`;
          if (n.dataset[guardado] === undefined) n.dataset[guardado] = n.getAttribute(a) || "";
          n.setAttribute(a, I.lang === "en" ? n.getAttribute(`data-en-${a}`) : n.dataset[guardado]);
        });
      });
      const titulo = document.querySelector("meta[name='titulo-en']");
      if (titulo) {
        if (!I._tituloEs) I._tituloEs = document.title;
        document.title = I.lang === "en" ? titulo.content : I._tituloEs;
      }
      document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === I.lang)));
    },

    cambiar(lang) {
      if (lang === I.lang) return;
      I.lang = lang;
      try { localStorage.setItem(CLAVE, lang); } catch (e) { /* sin almacenamiento */ }
      const url = new URL(location.href);
      url.searchParams.set("lang", lang);
      history.replaceState(null, "", url);
      I.aplicar();
      document.dispatchEvent(new CustomEvent("idioma", { detail: lang }));
    },
  };
  window.ML_IDIOMA = I;

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-lang]");
    if (b) I.cambiar(b.dataset.lang);
  });
  // Este script va al final del <body>, antes de app.js: el contenido ya está en el DOM.
  I.aplicar();
})();

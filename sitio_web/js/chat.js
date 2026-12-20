// Chat flotante con el agente experto de MarketLens: siempre disponible en la esquina inferior
// derecha. La conversación se guarda solo en esta pestaña del navegador (sessionStorage).
(function () {
  "use strict";
  const LOCAL = ["localhost", "127.0.0.1", ""].includes(location.hostname);
  const API = new URLSearchParams(location.search).get("api")
    || (LOCAL ? "http://127.0.0.1:8000" : "https://api-marketlens.onrender.com");
  const CLAVE = "marketlens-chat";
  const SALUDO = "Hola, soy el agente de MarketLens, experto en este proyecto. Puedo darte la proyección de Ecopetrol o Bancolombia, explicarte el análisis del error, los datos y variables, la validación walk-forward, cómo está construido y qué aprendimos. ¿Qué quieres saber?";
  const SUGERENCIAS = [
    "¿Cuál es la proyección de Ecopetrol?",
    "¿Le gana a un modelo ingenuo?",
    "¿Por qué el rango del 90 %?",
    "¿Cómo funciona el walk-forward?",
    "¿Qué datos usa el modelo?",
  ];

  const raiz = document.createElement("div");
  raiz.className = "chat-flotante";
  raiz.innerHTML = `
    <button type="button" class="chat-lanzador" aria-expanded="false" aria-controls="chat-panel">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 9.5h8M8 12.5h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <span>Pregúntale al agente</span>
    </button>
    <section class="chat-panel" id="chat-panel" role="dialog" aria-label="Agente de MarketLens" hidden>
      <header class="chat-cabecera">
        <div><b>Agente MarketLens</b><span>Experto en el proyecto · con IA</span></div>
        <div class="chat-acciones">
          <button type="button" class="chat-nuevo" title="Conversación nueva" aria-label="Empezar una conversación nueva">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <button type="button" class="chat-cerrar" aria-label="Cerrar el chat">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
        </div>
      </header>
      <div class="chat-log" role="log" aria-live="polite"></div>
      <div class="chat-sugerencias"></div>
      <form class="chat-envio">
        <input maxlength="500" autocomplete="off" aria-label="Tu pregunta" placeholder="Escribe tu pregunta">
        <button class="boton" aria-label="Enviar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>
      </form>
      <p class="chat-nota">No da recomendaciones de inversión. No escribas datos personales: los mensajes se procesan con Groq. <a href="privacidad.html">Privacidad</a></p>
    </section>`;
  document.body.append(raiz);

  const lanzador = raiz.querySelector(".chat-lanzador");
  const panel = raiz.querySelector(".chat-panel");
  const log = raiz.querySelector(".chat-log");
  const sugerencias = raiz.querySelector(".chat-sugerencias");
  const formulario = raiz.querySelector(".chat-envio");
  const entrada = formulario.querySelector("input");
  const boton = formulario.querySelector("button");
  let historial = [];
  try { historial = JSON.parse(sessionStorage.getItem(CLAVE)) || []; } catch (e) { historial = []; }

  function guardar() {
    try { sessionStorage.setItem(CLAVE, JSON.stringify(historial.slice(-20))); } catch (e) { /* sin almacenamiento */ }
  }
  function burbuja(texto, clase) {
    const d = document.createElement("div");
    d.className = "msg " + clase;
    d.textContent = texto;
    log.append(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }
  function pintar() {
    log.replaceChildren();
    burbuja(SALUDO, "agente");
    historial.forEach((m) => burbuja(m.contenido, m.rol));
    sugerencias.hidden = historial.length > 0;
  }
  sugerencias.innerHTML = SUGERENCIAS.map((s) => `<button type="button">${s}</button>`).join("");

  function abrir(enfocar = true) {
    panel.hidden = false;
    lanzador.setAttribute("aria-expanded", "true");
    raiz.classList.add("abierto");
    log.scrollTop = log.scrollHeight;
    if (enfocar) entrada.focus();
  }
  function cerrar() {
    panel.hidden = true;
    lanzador.setAttribute("aria-expanded", "false");
    raiz.classList.remove("abierto");
    lanzador.focus();
  }

  async function enviar(mensaje) {
    mensaje = (mensaje || "").trim();
    if (!mensaje || boton.disabled) return;
    abrir(false);
    sugerencias.hidden = true;
    burbuja(mensaje, "usuario");
    historial.push({ rol: "usuario", contenido: mensaje });
    entrada.value = "";
    boton.disabled = true;
    const espera = burbuja("Pensando… (si la API estaba en reposo, la primera respuesta puede tardar cerca de un minuto)", "agente espera");

    let enviados = historial.slice(-10);
    while (enviados.length && enviados[0].rol !== "usuario") enviados.shift();
    const control = new AbortController();
    const limite = setTimeout(() => control.abort(), 90000);
    try {
      const r = await fetch(API + "/agente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensajes: enviados }),
        signal: control.signal,
      });
      const cuerpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof cuerpo.detail === "string" ? cuerpo.detail : `No fue posible responder (código ${r.status}).`);
      espera.className = "msg agente";
      espera.textContent = cuerpo.respuesta;
      historial.push({ rol: "agente", contenido: cuerpo.respuesta });
      guardar();
    } catch (error) {
      historial.pop();
      espera.className = "msg error";
      espera.textContent = error.name === "AbortError" ? "La consulta tardó demasiado. Intenta de nuevo."
        : error.message === "Failed to fetch" ? "No fue posible conectar con el agente. Intenta de nuevo en un momento." : error.message;
    } finally {
      clearTimeout(limite);
      boton.disabled = false;
      log.scrollTop = log.scrollHeight;
      entrada.focus();
    }
  }

  lanzador.addEventListener("click", () => (panel.hidden ? abrir() : cerrar()));
  raiz.querySelector(".chat-cerrar").addEventListener("click", cerrar);
  raiz.querySelector(".chat-nuevo").addEventListener("click", () => { historial = []; guardar(); pintar(); entrada.focus(); });
  formulario.addEventListener("submit", (e) => { e.preventDefault(); enviar(entrada.value); });
  sugerencias.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) enviar(b.textContent); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) cerrar(); });
  // Enlaces de la página que abren el chat (el href a agente.html queda como respaldo sin JavaScript)
  document.addEventListener("click", (e) => {
    const abre = e.target.closest("[data-abrir-chat]");
    if (abre) { e.preventDefault(); abrir(); return; }
    const pregunta = e.target.closest("[data-preguntar]");
    if (pregunta) enviar(pregunta.textContent);
  });
  pintar();
})();

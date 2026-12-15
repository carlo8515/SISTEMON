// Utilidades de interfaz compartidas por login y panel.
import { evaluarFuerza } from "./cripto.js";

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

export function mostrarAviso(el, tipo, texto) {
  el.className = `aviso aviso-${tipo}`;
  el.textContent = texto;
  el.hidden = false;
}
export const ocultarAviso = (el) => { el.hidden = true; };

export async function conCarga(boton, fn) {
  boton.disabled = true;
  boton.classList.add("cargando");
  try {
    return await fn();
  } finally {
    boton.disabled = false;
    boton.classList.remove("cargando");
  }
}

export function conectarOjos(raiz = document) {
  $$("[data-ojo]", raiz).forEach((b) =>
    b.addEventListener("click", () => {
      const input = document.getElementById(b.dataset.ojo);
      const ver = input.type === "password";
      input.type = ver ? "text" : "password";
      b.setAttribute("aria-pressed", String(ver));
      b.setAttribute("aria-label", ver ? "Ocultar contraseña" : "Mostrar contraseña");
      input.focus();
    })
  );
}

export function conectarMayus(input, aviso) {
  const revisar = (e) => { if (e.getModifierState) aviso.hidden = !e.getModifierState("CapsLock"); };
  input.addEventListener("keydown", revisar);
  input.addEventListener("keyup", revisar);
  input.addEventListener("blur", () => { aviso.hidden = true; });
}

export function conectarMedidor(input, contenedor, extras = () => []) {
  const barra = $(".medidor-barra", contenedor);
  const texto = $(".medidor-texto", contenedor);
  const actualizar = () => {
    const r = evaluarFuerza(input.value, extras());
    const vacio = !input.value;
    contenedor.dataset.nivel = vacio ? "" : r.puntos;
    barra.style.setProperty("--nivel", vacio ? 0 : (r.puntos + 1) / 5);
    texto.textContent = vacio ? "" : r.sugerencia ? `${r.etiqueta} · ${r.sugerencia}` : r.etiqueta;
    for (const [req, ok] of Object.entries(r.requisitos)) {
      $(`[data-req="${req}"]`, contenedor)?.classList.toggle("ok", ok);
    }
  };
  input.addEventListener("input", actualizar);
  actualizar();
  return () => evaluarFuerza(input.value, extras());
}

export function formatearTiempo(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${String(m).padStart(2, "0")} min`;
  return `${m}:${String(x).padStart(2, "0")}`;
}

export const formatearFecha = (t) =>
  t ? new Date(t).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" }) : "—";

export function descargarTexto(nombre, texto) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([texto], { type: "text/plain;charset=utf-8" }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function copiar(texto, boton) {
  try {
    await navigator.clipboard.writeText(texto);
    const original = boton.textContent;
    boton.textContent = "¡Copiado!";
    setTimeout(() => { boton.textContent = original; }, 1500);
  } catch {
    boton.textContent = "No se pudo copiar";
  }
}

export function textoCodigos(codigos, email) {
  return [
    "SISTEMON — Códigos de recuperación",
    `Cuenta: ${email}`,
    `Generados: ${new Date().toLocaleString("es")}`,
    "",
    "Cada código se puede usar UNA sola vez para entrar o restablecer la contraseña.",
    "",
    ...codigos,
  ].join("\n");
}

export function pintarCodigos(lista, codigos) {
  lista.replaceChildren(
    ...codigos.map((c) => {
      const li = document.createElement("li");
      li.textContent = c;
      return li;
    })
  );
}

// Casillas de 6 dígitos con pegado y avance automático.
export function conectarOtp(contenedor, alCompletar) {
  const casillas = $$("input", contenedor);
  const valor = () => casillas.map((c) => c.value).join("");
  casillas.forEach((c, i) => {
    c.addEventListener("input", () => {
      c.value = c.value.replace(/\D/g, "").slice(-1);
      if (c.value && i < casillas.length - 1) casillas[i + 1].focus();
      if (valor().length === casillas.length) alCompletar(valor());
    });
    c.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !c.value && i > 0) casillas[i - 1].focus();
      if (e.key === "ArrowLeft" && i > 0) casillas[i - 1].focus();
      if (e.key === "ArrowRight" && i < casillas.length - 1) casillas[i + 1].focus();
    });
    c.addEventListener("paste", (e) => {
      const digitos = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, casillas.length);
      if (!digitos) return;
      e.preventDefault();
      casillas.forEach((x, j) => { x.value = digitos[j] || ""; });
      casillas[Math.min(digitos.length, casillas.length - 1)].focus();
      if (digitos.length === casillas.length) alCompletar(digitos);
    });
  });
  return {
    valor,
    limpiar() {
      casillas.forEach((c) => { c.value = ""; });
      casillas[0].focus();
    },
    enfocar: () => casillas[0].focus(),
    sacudir() {
      contenedor.classList.remove("sacudir");
      void contenedor.offsetWidth;
      contenedor.classList.add("sacudir");
    },
  };
}

// Mantiene viva la sesión con la actividad, actualiza la cuenta atrás cada segundo
// y sale si la sesión caduca o se cierra (también desde otra pestaña).
export function vigilarSesion(auth, alTic, alSalir) {
  let ultimaRenovacion = 0, saliendo = false;
  const salir = (motivo) => { if (!saliendo) { saliendo = true; alSalir(motivo); } };
  const actividad = async () => {
    if (Date.now() - ultimaRenovacion > 15000) {
      ultimaRenovacion = Date.now();
      if (!(await auth.renovarActividad())) salir("expirada");
    }
  };
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach((ev) => addEventListener(ev, actividad, { passive: true }));
  const tic = async () => {
    const s = await auth.sesionActual();
    if (!s) return salir("expirada");
    alTic(s, auth.limiteSesion(s) - Date.now());
  };
  tic();
  setInterval(tic, 1000);
  auth.alCerrarseLaSesion(() => salir("salida"));
}

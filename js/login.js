import * as auth from "./auth.js";
import { $$, mostrarAviso, ocultarAviso, conCarga, conectarOjos, conectarMayus, conectarMedidor, conectarOtp } from "./ui.js";
import { particulas, focoDeLuz, inclinar, ondas, movimientoReducido } from "./efectos.js";
import { PASO_TOTP_MS } from "./cripto.js";
import { SUPABASE_URL, SUPABASE_CLAVE } from "./config.js";

const id = (x) => document.getElementById(x);
const aviso = id("aviso");
const VISTAS = ["entrar", "registro", "confirmar", "2fa", "recuperar", "nueva"];
let correoPendiente = "";

// ---------- Efectos ----------
particulas(id("particulas"));

// ---------- Estado del sistema en vivo ----------
id("id-sesion").textContent = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
const relojEstado = () => { id("be-hora").textContent = new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" }); };
relojEstado();
setInterval(relojEstado, 1000);
async function medirNube() {
  const t0 = performance.now();
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: SUPABASE_CLAVE }, cache: "no-store" });
    const ms = Math.round(performance.now() - t0);
    id("be-latencia").textContent = r.ok ? `${ms} ms` : "ERROR";
    estadoServicio("srv-auth", r.ok, r.ok ? `${ms} ms` : "error");
    id("be-latencia").style.color = !r.ok ? "#fca5a5" : ms < 250 ? "#6ee7b7" : "#fcd34d";
  } catch {
    id("be-latencia").textContent = "SIN CONEXIÓN";
    estadoServicio("srv-auth", false, "sin conexión");
    id("be-latencia").style.color = "#fca5a5";
  }
}
medirNube().then(medirNube); // la primera medición incluye abrir la conexión
setInterval(() => { if (!document.hidden) medirNube(); }, 15000);
if (!matchMedia("(pointer: coarse)").matches) {
  addEventListener("pointermove", (e) => { id("holo-cursor").style.left = `${e.clientX}px`; id("holo-cursor").style.top = `${e.clientY}px`; }, { passive: true });
}
focoDeLuz([id("tarjeta")]);
inclinar(id("tarjeta"), 3);
ondas();
setInterval(() => {
  const resta = PASO_TOTP_MS - (Date.now() % PASO_TOTP_MS);
  id("otp-barra").style.width = `${(resta / PASO_TOTP_MS) * 100}%`;
}, 1000);

// ---------- Utilidades ----------
function mostrarVista(nombre, { mantenerAviso = false } = {}) {
  for (const v of VISTAS) id(`vista-${v}`).hidden = v !== nombre;
  const conPestanas = ["entrar", "registro"].includes(nombre);
  id("pestanas").hidden = !conPestanas;
  if (conPestanas) id("pestanas").dataset.activa = nombre;
  id("tab-entrar").setAttribute("aria-selected", String(nombre === "entrar"));
  id("tab-registro").setAttribute("aria-selected", String(nombre === "registro"));
  if (!mantenerAviso) ocultarAviso(aviso);
  id(`vista-${nombre}`).querySelector("input:not([type=checkbox])")?.focus();
}

function errorCampo(campoId, texto) {
  id(`${campoId}-error`).textContent = texto || "";
  id(campoId).setAttribute("aria-invalid", texto ? "true" : "false");
  return !texto;
}

function limpiarErrores(form) {
  $$(".error-campo", form).forEach((e) => { e.textContent = ""; });
  $$("[aria-invalid]", form).forEach((e) => e.removeAttribute("aria-invalid"));
}

async function accesoConcedido() {
  let nombre = "";
  try { nombre = (await auth.datosUsuario()).nombre.split(" ")[0]; } catch {}
  id("exito-texto").textContent = nombre ? `Bienvenido, ${nombre}. Entrando a SISTEMON…` : "Entrando a SISTEMON…";
  id("exito").hidden = false;
  const espera = movimientoReducido ? 300 : 1700;
  setTimeout(() => document.querySelector(".auth-contenedor").classList.add("saliendo"), espera - 400);
  setTimeout(() => location.replace("index.html"), espera);
}

function pantallaConfirmar(email, titulo, texto) {
  correoPendiente = email;
  id("confirmar-titulo").textContent = titulo;
  id("confirmar-texto").textContent = texto;
  mostrarVista("confirmar");
}

// ---------- Navegación ----------
id("tab-entrar").addEventListener("click", () => mostrarVista("entrar"));
id("tab-registro").addEventListener("click", () => mostrarVista("registro"));
$$("[data-ir]").forEach((b) =>
  b.addEventListener("click", async () => {
    if (b.dataset.ir === "entrar" && !id("vista-2fa").hidden) await auth.cancelar2fa();
    if (b.dataset.ir === "recuperar") id("recuperar-email").value = id("entrar-email").value;
    mostrarVista(b.dataset.ir);
  })
);

conectarOjos();
conectarMayus(id("entrar-password"), id("entrar-mayus"));
conectarMayus(id("registro-password"), id("registro-mayus"));
const fuerzaRegistro = conectarMedidor(id("registro-password"), id("registro-medidor"), () => [id("registro-nombre").value, id("registro-email").value]);
const fuerzaNueva = conectarMedidor(id("nueva-password"), id("nueva-medidor"));

// ---------- Entrar ----------
id("vista-entrar").addEventListener("submit", async (e) => {
  e.preventDefault();
  limpiarErrores(e.target);
  const email = id("entrar-email").value.trim();
  const password = id("entrar-password").value;
  let ok = errorCampo("entrar-email", !email ? "Escribe tu correo." : !auth.correoValido(email) ? "El correo no es válido." : "");
  ok = errorCampo("entrar-password", !password ? "Escribe tu contraseña." : "") && ok;
  if (!ok) return;

  const r = await conCarga(id("entrar-boton"), () => auth.iniciarSesion(email, password, id("entrar-recordar").checked));
  id("entrar-password").value = "";
  if (r.estado === "ok") return accesoConcedido();
  if (r.estado === "2fa") return abrir2fa();
  if (r.estado === "sin-confirmar") {
    return pantallaConfirmar(email, "Confirma tu correo", "Tu cuenta aún no está activada. Abre el enlace que te enviamos por correo y después inicia sesión.");
  }
  if (r.estado === "bloqueado") return mostrarAviso(aviso, "alerta", "Demasiados intentos. Por seguridad, espera unos minutos antes de volver a intentarlo.");
  mostrarAviso(aviso, "error", r.mensaje);
});

// ---------- Registro ----------
id("vista-registro").addEventListener("submit", async (e) => {
  e.preventDefault();
  limpiarErrores(e.target);
  const nombre = id("registro-nombre").value.trim();
  const email = id("registro-email").value.trim();
  const password = id("registro-password").value;
  const fuerza = fuerzaRegistro();
  let ok = errorCampo("registro-nombre", nombre.length < 2 ? "Escribe tu nombre." : "");
  ok = errorCampo("registro-email", !auth.correoValido(email) ? "Escribe un correo válido." : "") && ok;
  ok = errorCampo("registro-password", !fuerza.valida ? `La contraseña no es suficientemente segura. ${fuerza.sugerencia || ""}`.trim() : "") && ok;
  ok = errorCampo("registro-confirmar", password !== id("registro-confirmar").value ? "Las contraseñas no coinciden." : "") && ok;
  if (!ok) return;

  try {
    const r = await conCarga(id("registro-boton"), () => auth.registrar({ nombre, email, password }));
    e.target.reset();
    id("registro-password").dispatchEvent(new Event("input"));
    if (!r.confirmar) return accesoConcedido();
    id("entrar-email").value = email;
    pantallaConfirmar(email, "¡Cuenta creada! Revisa tu correo", `Te enviamos un enlace a ${email}. Ábrelo para activar tu cuenta y después inicia sesión.`);
  } catch (err) {
    mostrarAviso(aviso, "error", err.message);
  }
});

id("confirmar-reenviar").addEventListener("click", async (e) => {
  try {
    await conCarga(e.currentTarget, () => auth.reenviarConfirmacion(correoPendiente));
    mostrarAviso(aviso, "ok", "Correo reenviado. Revisa tu bandeja de entrada.");
  } catch (err) {
    mostrarAviso(aviso, "error", err.message);
  }
});

// ---------- Verificación en dos pasos ----------
const otp = conectarOtp(id("otp"), () => id("vista-2fa").requestSubmit());
function abrir2fa() {
  mostrarVista("2fa", { mantenerAviso: true });
  otp.limpiar();
}

id("vista-2fa").addEventListener("submit", async (e) => {
  e.preventDefault();
  const codigo = otp.valor();
  if (codigo.length !== 6) return mostrarAviso(aviso, "error", "Escribe los 6 dígitos.");
  const r = await conCarga(id("2fa-boton"), () => auth.verificar2fa(codigo));
  if (r.estado === "ok") return accesoConcedido();
  otp.sacudir();
  otp.limpiar();
  mostrarAviso(aviso, r.estado === "bloqueado" ? "alerta" : "error", r.estado === "bloqueado"
    ? "Demasiados intentos. Espera unos minutos."
    : r.mensaje);
});

// ---------- Recuperar contraseña ----------
id("vista-recuperar").addEventListener("submit", async (e) => {
  e.preventDefault();
  limpiarErrores(e.target);
  const email = id("recuperar-email").value.trim();
  if (!errorCampo("recuperar-email", !auth.correoValido(email) ? "Escribe un correo válido." : "")) return;
  try {
    await conCarga(id("recuperar-boton"), () => auth.pedirRestablecimiento(email));
    pantallaConfirmar(email, "Revisa tu correo", `Si ${email} tiene una cuenta, recibirás un enlace para crear una contraseña nueva.`);
    id("confirmar-reenviar").hidden = true;
  } catch (err) {
    mostrarAviso(aviso, "error", err.message);
  }
});

id("vista-nueva").addEventListener("submit", async (e) => {
  e.preventDefault();
  limpiarErrores(e.target);
  const password = id("nueva-password").value;
  const fuerza = fuerzaNueva();
  let ok = errorCampo("nueva-password", !fuerza.valida ? `La contraseña no es suficientemente segura. ${fuerza.sugerencia || ""}`.trim() : "");
  ok = errorCampo("nueva-confirmar", password !== id("nueva-confirmar").value ? "Las contraseñas no coinciden." : "") && ok;
  if (!ok) return;
  try {
    await conCarga(id("nueva-boton"), () => auth.guardarNuevaPassword(password));
    e.target.reset();
    history.replaceState(null, "", location.pathname);
    mostrarVista("entrar");
    mostrarAviso(aviso, "ok", "Contraseña cambiada. Ya puedes iniciar sesión con la nueva.");
  } catch (err) {
    mostrarAviso(aviso, "error", err.message);
  }
});

// ---------- Al llegar a la página ----------
const MENSAJES = {
  salida: ["ok", "Has cerrado sesión correctamente."],
  expirada: ["alerta", "Tu sesión caducó por inactividad. Vuelve a iniciar sesión."],
  todas: ["ok", "Se cerraron todas las sesiones."],
  eliminada: ["info", "Tu cuenta ha sido eliminada."],
};

async function arrancar() {
  const motivo = new URLSearchParams(location.search).get("motivo");
  const hash = new URLSearchParams(auth.HASH_INICIAL.slice(1));

  if (auth.vieneDeRecuperacion()) {
    mostrarVista("nueva");
    return;
  }
  auth.alEntrarEnRecuperacion(() => mostrarVista("nueva"));

  if (hash.get("error_description")) {
    mostrarVista("entrar");
    mostrarAviso(aviso, "error", "El enlace no es válido o ha caducado. Pide uno nuevo.");
    history.replaceState(null, "", location.pathname);
    return;
  }

  if (await auth.sesionActual()) {
    // Viene del enlace de confirmación o ya tenía sesión.
    if (hash.get("type") === "signup") return accesoConcedido();
    return location.replace("index.html");
  }
  if (await auth.hay2faPendiente()) return abrir2fa();

  mostrarVista("entrar");
  if (MENSAJES[motivo]) mostrarAviso(aviso, ...MENSAJES[motivo]);
  if (motivo) history.replaceState(null, "", location.pathname);
}
arrancar();

// ---------- Centro de control del área de Sistemas ----------
function estadoServicio(idEl, ok, texto) {
  const el = id(idEl);
  el.textContent = texto;
  el.closest("li").classList.toggle("mal", !ok);
  const caidos = document.querySelectorAll(".servicios li.mal").length;
  const estado = id("noc-estado");
  estado.classList.toggle("mal", caidos > 0);
  estado.lastChild.textContent = caidos ? " INCIDENCIA" : " OPERATIVO";
}

// Tiempo en servicio (desde la puesta en marcha de SISTEMON)
const ARRANQUE = Date.UTC(2026, 11, 11, 12, 0, 0);
const uptime = () => {
  const t = Math.floor((Date.now() - ARRANQUE) / 1000);
  const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60), sg = t % 60;
  id("noc-uptime").textContent = `uptime ${d}d ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sg).padStart(2, "0")}`;
};
uptime();
setInterval(uptime, 1000);

// Terminal con comandos de diagnóstico (altura fija: nunca mueve la página)
(function terminal() {
  const pre = id("terminal");
  const GUION = [
    ["cmd", "$ sistemon status --all"],
    ["ok", "✓ auth      operativo"],
    ["ok", "✓ database  operativo"],
    ["ok", "✓ mail      operativo"],
    ["cmd", "$ sistemon check --tls"],
    ["ok", "✓ TLS 1.3 · certificado válido"],
    ["cmd", "$ sistemon policy --rls"],
    ["ok", "✓ 4 tablas protegidas · acceso por usuario"],
    ["cmd", "$ sistemon sesiones --activas"],
    ["dim", "esperando inicio de sesión…"],
  ];
  const MAX = 5;
  const lineas = [];
  const pintar = () => {
    pre.replaceChildren(...lineas.slice(-MAX).map(([c, t], i, arr) => {
      const span = document.createElement("span");
      span.className = c;
      span.textContent = t + (i < arr.length - 1 ? "\n" : "");
      return span;
    }));
  };
  let i = 0;
  const siguiente = () => {
    const [clase, texto] = GUION[i % GUION.length];
    i++;
    if (movimientoReducido || clase !== "cmd") {
      lineas.push([clase, texto]);
      pintar();
      return setTimeout(siguiente, clase === "cmd" ? 500 : 650);
    }
    const linea = [clase, ""];
    lineas.push(linea);
    let n = 0;
    const tic = setInterval(() => {
      linea[1] = texto.slice(0, ++n) + (n < texto.length ? "▋" : "");
      pintar();
      if (n >= texto.length) { clearInterval(tic); setTimeout(siguiente, 400); }
    }, 45);
  };
  siguiente();
})();

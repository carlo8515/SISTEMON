import * as auth from "./auth.js";
import {
  $$, mostrarAviso, ocultarAviso, conCarga, conectarOjos, conectarMayus, conectarMedidor,
  conectarOtp, formatearTiempo, descargarTexto, copiar, textoCodigos, pintarCodigos,
} from "./ui.js";
import { particulas, focoDeLuz, inclinar, ondas, maquinaDeEscribir, contar, movimientoReducido } from "./efectos.js";
import { PASO_TOTP_MS } from "./cripto.js";

const id = (x) => document.getElementById(x);

// ---------- Efectos ----------
particulas(id("particulas"));
focoDeLuz([id("tarjeta")]);
inclinar(id("tarjeta"), 3);
ondas();
maquinaDeEscribir(id("escribiendo"), ["para hacerlo todo fácil.", "para enviar correos.", "para organizar tus tareas.", "para ahorrarte tiempo.", "siempre a tu lado."]);
setTimeout(() => $$("[data-contar]").forEach((el) => contar(el, Number(el.dataset.contar), 1600)), 700);

// Barra que muestra cuánto le queda al código de 6 dígitos actual.
setInterval(() => {
  const resta = PASO_TOTP_MS - (Date.now() % PASO_TOTP_MS);
  id("otp-barra").style.width = `${(resta / PASO_TOTP_MS) * 100}%`;
}, 1000);

function accesoConcedido() {
  let nombre = "";
  try { nombre = auth.datosUsuario().nombre.split(" ")[0]; } catch {}
  id("exito-texto").textContent = nombre ? `Bienvenido, ${nombre}. Entrando a SISTEMON…` : "Entrando a SISTEMON…";
  id("exito").hidden = false;
  const espera = movimientoReducido ? 300 : 1700;
  setTimeout(() => document.querySelector(".auth-contenedor").classList.add("saliendo"), espera - 400);
  setTimeout(() => location.replace("index.html"), espera);
}
const aviso = id("aviso");
const VISTAS = ["entrar", "registro", "codigos", "2fa", "recuperar"];
let temporizadorBloqueo = null;
let codigosNuevos = [];
let emailNuevo = "";

// Si ya hay sesión, directo al panel.
if (auth.sesionActual()) location.replace("index.html");

function mostrarVista(nombre, { mantenerAviso = false } = {}) {
  for (const v of VISTAS) id(`vista-${v}`).hidden = v !== nombre;
  id("pestanas").hidden = !["entrar", "registro"].includes(nombre);
  if (["entrar", "registro"].includes(nombre)) id("pestanas").dataset.activa = nombre;
  id("tab-entrar").setAttribute("aria-selected", String(nombre === "entrar"));
  id("tab-registro").setAttribute("aria-selected", String(nombre === "registro"));
  if (!mantenerAviso) ocultarAviso(aviso);
  const primero = id(`vista-${nombre}`).querySelector("input:not([type=checkbox])");
  primero?.focus();
}

function errorCampo(campoId, texto) {
  const input = id(campoId);
  id(`${campoId}-error`).textContent = texto || "";
  input.setAttribute("aria-invalid", texto ? "true" : "false");
  return !texto;
}

function limpiarErrores(form) {
  $$(".error-campo", form).forEach((e) => { e.textContent = ""; });
  $$("[aria-invalid]", form).forEach((e) => e.removeAttribute("aria-invalid"));
}

function mostrarBloqueo(hasta, boton) {
  clearInterval(temporizadorBloqueo);
  const tic = () => {
    const resta = hasta - Date.now();
    if (resta <= 0) {
      clearInterval(temporizadorBloqueo);
      boton.disabled = false;
      mostrarAviso(aviso, "info", "Ya puedes volver a intentarlo.");
      return;
    }
    boton.disabled = true;
    mostrarAviso(aviso, "alerta", `Demasiados intentos fallidos. Por seguridad, espera ${formatearTiempo(resta)} antes de volver a intentarlo.`);
  };
  tic();
  temporizadorBloqueo = setInterval(tic, 1000);
}

function manejarResultado(r, boton) {
  if (r.estado === "bloqueado") return mostrarBloqueo(r.hasta, boton);
  if (r.estado === "error") {
    const resta = r.restantes != null && r.restantes <= 2 ? ` Te quedan ${r.restantes} intento(s) antes del bloqueo.` : "";
    return mostrarAviso(aviso, "error", `Los datos no son correctos.${resta}`);
  }
}

// ---------- Pestañas y navegación ----------
id("tab-entrar").addEventListener("click", () => mostrarVista("entrar"));
id("tab-registro").addEventListener("click", () => mostrarVista("registro"));
$$("[data-ir]").forEach((b) =>
  b.addEventListener("click", () => {
    if (b.dataset.ir === "entrar") auth.cancelar2fa();
    if (b.dataset.ir === "recuperar") id("recuperar-email").value = id("entrar-email").value;
    mostrarVista(b.dataset.ir);
  })
);

conectarOjos();
conectarMayus(id("entrar-password"), id("entrar-mayus"));
conectarMayus(id("registro-password"), id("registro-mayus"));
const fuerzaRegistro = conectarMedidor(id("registro-password"), id("registro-medidor"), () => [
  id("registro-nombre").value,
  id("registro-email").value,
]);
const fuerzaRecuperar = conectarMedidor(id("recuperar-password"), id("recuperar-medidor"), () => [id("recuperar-email").value]);

// ---------- Entrar ----------
id("vista-entrar").addEventListener("submit", async (e) => {
  e.preventDefault();
  limpiarErrores(e.target);
  const email = id("entrar-email").value;
  const password = id("entrar-password").value;
  let ok = errorCampo("entrar-email", !email ? "Escribe tu correo." : !auth.correoValido(email) ? "El correo no es válido." : "");
  ok = errorCampo("entrar-password", !password ? "Escribe tu contraseña." : "") && ok;
  if (!ok) return;

  const boton = id("entrar-boton");
  const r = await conCarga(boton, () => auth.iniciarSesion(email, password, id("entrar-recordar").checked));
  if (r.estado === "ok") return accesoConcedido();
  if (r.estado === "2fa") {
    id("entrar-password").value = "";
    return abrir2fa();
  }
  id("entrar-password").value = "";
  manejarResultado(r, boton);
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
    codigosNuevos = await conCarga(id("registro-boton"), () => auth.registrar({ nombre, email, password }));
    emailNuevo = email.toLowerCase();
    e.target.reset();
    id("registro-password").dispatchEvent(new Event("input"));
    pintarCodigos(id("codigos-lista"), codigosNuevos);
    id("codigos-guardados").checked = false;
    id("codigos-continuar").disabled = true;
    mostrarVista("codigos");
    mostrarAviso(aviso, "ok", "¡Cuenta creada! Solo falta un paso.");
  } catch (err) {
    errorCampo("registro-email", err.message);
  }
});

id("codigos-copiar").addEventListener("click", (e) => copiar(codigosNuevos.join("\n"), e.currentTarget));
id("codigos-descargar").addEventListener("click", () =>
  descargarTexto("sistemon-codigos-recuperacion.txt", textoCodigos(codigosNuevos, emailNuevo))
);
id("codigos-guardados").addEventListener("change", (e) => { id("codigos-continuar").disabled = !e.target.checked; });
id("codigos-continuar").addEventListener("click", () => {
  codigosNuevos = [];
  id("codigos-lista").replaceChildren();
  id("entrar-email").value = emailNuevo;
  mostrarVista("entrar");
  id("entrar-password").focus();
  mostrarAviso(aviso, "ok", "Tu cuenta está lista. Inicia sesión con tu nueva contraseña.");
});

// ---------- Verificación en dos pasos ----------
let usarRecuperacion = false;
const otp = conectarOtp(id("otp"), () => id("vista-2fa").requestSubmit());

function abrir2fa() {
  usarRecuperacion = false;
  actualizarModo2fa();
  mostrarVista("2fa");
  otp.limpiar();
}

function actualizarModo2fa() {
  id("2fa-otp").hidden = usarRecuperacion;
  id("2fa-recuperacion").hidden = !usarRecuperacion;
  id("2fa-texto").textContent = usarRecuperacion
    ? "Escribe uno de tus códigos de recuperación. Dejará de funcionar después de usarlo."
    : "Escribe el código de 6 dígitos de tu app de autenticación.";
  id("2fa-alternar").textContent = usarRecuperacion ? "Usar la app de autenticación" : "Usar un código de recuperación";
}

id("2fa-alternar").addEventListener("click", () => {
  usarRecuperacion = !usarRecuperacion;
  actualizarModo2fa();
  (usarRecuperacion ? id("2fa-codigo") : null)?.focus();
  if (!usarRecuperacion) otp.limpiar();
});

id("vista-2fa").addEventListener("submit", async (e) => {
  e.preventDefault();
  const codigo = usarRecuperacion ? id("2fa-codigo").value.trim() : otp.valor();
  if (usarRecuperacion ? codigo.length < 10 : codigo.length !== 6) {
    return mostrarAviso(aviso, "error", "Completa el código.");
  }
  const boton = id("2fa-boton");
  const r = await conCarga(boton, () => auth.verificar2fa(codigo));
  if (r.estado === "ok") return accesoConcedido();
  if (r.estado === "expirado") {
    mostrarVista("entrar");
    return mostrarAviso(aviso, "alerta", "La verificación tardó demasiado. Vuelve a iniciar sesión.");
  }
  otp.sacudir();
  otp.limpiar();
  id("2fa-codigo").value = "";
  manejarResultado(r, boton);
});

// ---------- Recuperar ----------
id("vista-recuperar").addEventListener("submit", async (e) => {
  e.preventDefault();
  limpiarErrores(e.target);
  const email = id("recuperar-email").value.trim();
  const codigo = id("recuperar-codigo").value.trim();
  const fuerza = fuerzaRecuperar();
  let ok = errorCampo("recuperar-email", !auth.correoValido(email) ? "Escribe un correo válido." : "");
  ok = errorCampo("recuperar-codigo", codigo.replace(/[\s-]/g, "").length !== 10 ? "El código tiene el formato XXXXX-XXXXX." : "") && ok;
  ok = errorCampo("recuperar-password", !fuerza.valida ? `La contraseña no es suficientemente segura. ${fuerza.sugerencia || ""}`.trim() : "") && ok;
  if (!ok) return;

  const boton = id("recuperar-boton");
  const r = await conCarga(boton, () => auth.restablecerPassword(email, codigo, id("recuperar-password").value));
  if (r.estado === "ok") {
    e.target.reset();
    id("recuperar-password").dispatchEvent(new Event("input"));
    id("entrar-email").value = email;
    mostrarVista("entrar");
    return mostrarAviso(aviso, "ok", `Contraseña cambiada. Te quedan ${r.codigosRestantes} código(s) de recuperación.`);
  }
  manejarResultado(r, boton);
});

// ---------- Mensajes al llegar ----------
const motivo = new URLSearchParams(location.search).get("motivo");
const MENSAJES = {
  salida: ["ok", "Has cerrado sesión correctamente."],
  expirada: ["alerta", "Tu sesión caducó por inactividad. Vuelve a iniciar sesión."],
  todas: ["ok", "Se cerraron todas las sesiones."],
  eliminada: ["info", "Tu cuenta ha sido eliminada."],
};
if (auth.hay2faPendiente()) abrir2fa();
else mostrarVista("entrar");
if (MENSAJES[motivo]) mostrarAviso(aviso, ...MENSAJES[motivo]);
if (motivo) history.replaceState(null, "", location.pathname);

// Cuentas y sesiones guardadas en este navegador (GitHub Pages no tiene servidor).
import {
  aleatorio, bytesAHex, hashPassword, igualdadSegura, sha256Hex, base32Codificar, verificarTotp,
} from "./cripto.js";

const K_USUARIOS = "sistemon.usuarios";
const K_INTENTOS = "sistemon.intentos";
const K_SESION = "sistemon.sesion";
const K_PENDIENTE = "sistemon.pendiente2fa";

const ITERACIONES = 210000;
const MAX_INTENTOS = 5;
const BLOQUEO_BASE_MS = 60 * 1000;
const PENDIENTE_MS = 5 * 60 * 1000;
export const INACTIVIDAD_MS = 15 * 60 * 1000;
export const RECORDAR_MS = 7 * 24 * 3600 * 1000;
const MAX_SESION_MS = 12 * 3600 * 1000;
const SAL_FICTICIA = "00".repeat(16);

const leer = (k, almacen = localStorage) => JSON.parse(almacen.getItem(k) || "null");
const escribir = (k, v, almacen = localStorage) => almacen.setItem(k, JSON.stringify(v));
const usuarios = () => leer(K_USUARIOS) || {};
const guardarUsuarios = (u) => escribir(K_USUARIOS, u);
const normalizar = (e) => String(e || "").trim().toLowerCase();

export const correoValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizar(e));

class ErrorAuth extends Error {}

// ---------- Utilidades internas ----------
function navegador() {
  const ua = navigator.userAgent;
  const nav = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const so = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS"
    : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return so ? `${nav} · ${so}` : nav;
}

function evento(u, tipo, ok = true) {
  u.historial = [{ fecha: Date.now(), tipo, ok, dispositivo: navegador() }, ...(u.historial || [])].slice(0, 25);
}

function nuevosCodigos() {
  return Array.from({ length: 8 }, () => {
    const h = bytesAHex(aleatorio(5)).toUpperCase();
    return `${h.slice(0, 5)}-${h.slice(5)}`;
  });
}
const limpiarCodigo = (c) => String(c).replace(/[\s-]/g, "").toUpperCase();
const hashearCodigos = (codigos) => Promise.all(codigos.map((c) => sha256Hex(limpiarCodigo(c))));

async function usarCodigoRecuperacion(u, codigo) {
  const h = await sha256Hex(limpiarCodigo(codigo));
  const i = (u.codigos || []).findIndex((x) => igualdadSegura(x, h));
  if (i < 0) return false;
  u.codigos.splice(i, 1); // cada código sirve una sola vez
  return true;
}

async function passwordCorrecta(u, password) {
  return igualdadSegura(await hashPassword(password, u.sal, u.iter), u.hash);
}

// Bloqueo por intentos: se guarda para cualquier correo, exista o no, para no revelar qué cuentas existen.
function estadoIntentos(email) {
  return (leer(K_INTENTOS) || {})[email] || { fallos: 0, bloqueos: 0, hasta: 0 };
}
function guardarIntentos(email, estado) {
  const todos = leer(K_INTENTOS) || {};
  todos[email] = estado;
  escribir(K_INTENTOS, todos);
}
function comprobarBloqueo(email) {
  const e = estadoIntentos(email);
  if (e.hasta > Date.now()) return { estado: "bloqueado", hasta: e.hasta };
  return null;
}
function registrarFallo(email) {
  const e = estadoIntentos(email);
  e.fallos++;
  if (e.fallos >= MAX_INTENTOS) {
    e.bloqueos++;
    e.hasta = Date.now() + BLOQUEO_BASE_MS * 2 ** (e.bloqueos - 1); // 1, 2, 4, 8... minutos
    e.fallos = 0;
    guardarIntentos(email, e);
    return { estado: "bloqueado", hasta: e.hasta };
  }
  guardarIntentos(email, e);
  return { estado: "error", restantes: MAX_INTENTOS - e.fallos };
}
const limpiarFallos = (email) => guardarIntentos(email, { fallos: 0, bloqueos: 0, hasta: 0 });

function crearSesion(email, recordar) {
  const todos = usuarios();
  const u = todos[email];
  const ahora = Date.now();
  const sesion = {
    token: bytesAHex(aleatorio(32)),
    email,
    version: u.version || 0,
    recordar: !!recordar,
    inicio: ahora,
    ultimaActividad: ahora,
    expira: ahora + (recordar ? RECORDAR_MS : MAX_SESION_MS),
  };
  u.accesoAnterior = u.ultimoAcceso || null;
  u.ultimoAcceso = ahora;
  evento(u, recordar ? "Inicio de sesión (recordado)" : "Inicio de sesión");
  guardarUsuarios(todos);
  sessionStorage.removeItem(K_SESION);
  localStorage.removeItem(K_SESION);
  escribir(K_SESION, sesion, recordar ? localStorage : sessionStorage);
  return sesion;
}

// ---------- API pública ----------
export async function registrar({ nombre, email, password }) {
  email = normalizar(email);
  const todos = usuarios();
  if (todos[email]) throw new ErrorAuth("Ya existe una cuenta con ese correo.");
  const sal = bytesAHex(aleatorio(16));
  const codigos = nuevosCodigos();
  todos[email] = {
    nombre: String(nombre).trim(),
    email,
    sal,
    hash: await hashPassword(password, sal, ITERACIONES),
    iter: ITERACIONES,
    creado: Date.now(),
    passwordCambiada: Date.now(),
    totp: null,
    ultimoPasoTotp: -1,
    codigos: await hashearCodigos(codigos),
    version: 0,
    historial: [],
  };
  evento(todos[email], "Cuenta creada");
  guardarUsuarios(todos);
  return codigos;
}

export async function iniciarSesion(email, password, recordar) {
  email = normalizar(email);
  const bloqueo = comprobarBloqueo(email);
  if (bloqueo) return bloqueo;

  const todos = usuarios();
  const u = todos[email];
  // Se calcula el hash aunque la cuenta no exista, para que el tiempo de respuesta sea igual.
  const hash = await hashPassword(password, u ? u.sal : SAL_FICTICIA, u ? u.iter : ITERACIONES);
  if (!u || !igualdadSegura(hash, u.hash)) {
    if (u) {
      evento(u, "Contraseña incorrecta", false);
      guardarUsuarios(todos);
    }
    return registrarFallo(email);
  }

  limpiarFallos(email);
  if (u.totp) {
    escribir(K_PENDIENTE, { email, recordar: !!recordar, expira: Date.now() + PENDIENTE_MS }, sessionStorage);
    return { estado: "2fa" };
  }
  crearSesion(email, recordar);
  return { estado: "ok" };
}

export function hay2faPendiente() {
  const p = leer(K_PENDIENTE, sessionStorage);
  return !!p && p.expira > Date.now();
}

export function cancelar2fa() {
  sessionStorage.removeItem(K_PENDIENTE);
}

export async function verificar2fa(codigo) {
  const p = leer(K_PENDIENTE, sessionStorage);
  if (!p || p.expira < Date.now()) {
    cancelar2fa();
    return { estado: "expirado" };
  }
  const bloqueo = comprobarBloqueo(p.email);
  if (bloqueo) return bloqueo;

  const todos = usuarios();
  const u = todos[p.email];
  let valido = false;
  if (/^\d{6}$/.test(codigo)) {
    const paso = await verificarTotp(u.totp, codigo);
    valido = paso > u.ultimoPasoTotp; // un código ya usado no vale dos veces
    if (valido) u.ultimoPasoTotp = paso;
  } else {
    valido = await usarCodigoRecuperacion(u, codigo);
    if (valido) evento(u, "Código de recuperación usado");
  }
  if (!valido) {
    evento(u, "Código 2FA incorrecto", false);
    guardarUsuarios(todos);
    return registrarFallo(p.email);
  }
  guardarUsuarios(todos);
  limpiarFallos(p.email);
  cancelar2fa();
  crearSesion(p.email, p.recordar);
  return { estado: "ok" };
}

export async function restablecerPassword(email, codigo, nueva) {
  email = normalizar(email);
  const bloqueo = comprobarBloqueo(email);
  if (bloqueo) return bloqueo;
  const todos = usuarios();
  const u = todos[email];
  if (!u || !(await usarCodigoRecuperacion(u, codigo))) return registrarFallo(email);
  u.sal = bytesAHex(aleatorio(16));
  u.hash = await hashPassword(nueva, u.sal, ITERACIONES);
  u.iter = ITERACIONES;
  u.passwordCambiada = Date.now();
  u.version = (u.version || 0) + 1; // cierra cualquier sesión abierta
  evento(u, "Contraseña restablecida con código");
  guardarUsuarios(todos);
  limpiarFallos(email);
  return { estado: "ok", codigosRestantes: u.codigos.length };
}

// ---------- Sesión ----------
function leerSesion() {
  return leer(K_SESION, sessionStorage) || leer(K_SESION, localStorage);
}

export function limiteSesion(s) {
  return s.recordar ? s.expira : Math.min(s.expira, s.ultimaActividad + INACTIVIDAD_MS);
}

export function sesionActual() {
  const s = leerSesion();
  if (!s) return null;
  const u = usuarios()[s.email];
  if (!u || (u.version || 0) !== s.version || limiteSesion(s) <= Date.now()) {
    cerrarSesion(false);
    return null;
  }
  return s;
}

export function renovarActividad() {
  const s = sesionActual();
  if (!s) return null;
  s.ultimaActividad = Date.now();
  escribir(K_SESION, s, s.recordar ? localStorage : sessionStorage);
  return s;
}

export function cerrarSesion(registrar = true) {
  const s = leerSesion();
  if (s && registrar) {
    const todos = usuarios();
    if (todos[s.email]) {
      evento(todos[s.email], "Cierre de sesión");
      guardarUsuarios(todos);
    }
  }
  sessionStorage.removeItem(K_SESION);
  localStorage.removeItem(K_SESION);
}

// ---------- Acciones con la sesión iniciada ----------
function usuarioDeSesion() {
  const s = sesionActual();
  if (!s) throw new ErrorAuth("Tu sesión ha terminado.");
  const todos = usuarios();
  return { s, todos, u: todos[s.email] };
}

export function datosUsuario() {
  const { u } = usuarioDeSesion();
  return {
    nombre: u.nombre,
    email: u.email,
    creado: u.creado,
    accesoAnterior: u.accesoAnterior,
    passwordCambiada: u.passwordCambiada,
    tiene2fa: !!u.totp,
    codigosRestantes: (u.codigos || []).length,
    historial: u.historial || [],
  };
}

export async function cambiarPassword(actual, nueva) {
  const { s, todos, u } = usuarioDeSesion();
  if (!(await passwordCorrecta(u, actual))) throw new ErrorAuth("La contraseña actual no es correcta.");
  if (await passwordCorrecta(u, nueva)) throw new ErrorAuth("La nueva contraseña debe ser distinta de la actual.");
  u.sal = bytesAHex(aleatorio(16));
  u.hash = await hashPassword(nueva, u.sal, ITERACIONES);
  u.iter = ITERACIONES;
  u.passwordCambiada = Date.now();
  u.version = (u.version || 0) + 1; // cierra las otras sesiones...
  evento(u, "Contraseña cambiada");
  guardarUsuarios(todos);
  s.version = u.version; // ...pero mantiene esta
  escribir(K_SESION, s, s.recordar ? localStorage : sessionStorage);
}

export function prepararTotp() {
  const { u } = usuarioDeSesion();
  const clave = base32Codificar(aleatorio(20));
  const uri = `otpauth://totp/SISTEMON:${encodeURIComponent(u.email)}?secret=${clave}&issuer=SISTEMON&algorithm=SHA1&digits=6&period=30`;
  return { clave, uri };
}

export async function confirmarTotp(clave, codigo) {
  const { todos, u } = usuarioDeSesion();
  const paso = await verificarTotp(clave, codigo);
  if (paso < 0) throw new ErrorAuth("El código no coincide. Revisa la hora de tu teléfono e inténtalo de nuevo.");
  u.totp = clave;
  u.ultimoPasoTotp = paso;
  evento(u, "Verificación en dos pasos activada");
  guardarUsuarios(todos);
}

export async function desactivarTotp(password) {
  const { todos, u } = usuarioDeSesion();
  if (!(await passwordCorrecta(u, password))) throw new ErrorAuth("Contraseña incorrecta.");
  u.totp = null;
  u.ultimoPasoTotp = -1;
  evento(u, "Verificación en dos pasos desactivada");
  guardarUsuarios(todos);
}

export async function regenerarCodigos(password) {
  const { todos, u } = usuarioDeSesion();
  if (!(await passwordCorrecta(u, password))) throw new ErrorAuth("Contraseña incorrecta.");
  const codigos = nuevosCodigos();
  u.codigos = await hashearCodigos(codigos);
  evento(u, "Códigos de recuperación regenerados");
  guardarUsuarios(todos);
  return codigos;
}

export function cerrarTodasLasSesiones() {
  const { todos, u } = usuarioDeSesion();
  u.version = (u.version || 0) + 1;
  evento(u, "Todas las sesiones cerradas");
  guardarUsuarios(todos);
  cerrarSesion(false);
}

export async function eliminarCuenta(password) {
  const { s, todos, u } = usuarioDeSesion();
  if (!(await passwordCorrecta(u, password))) throw new ErrorAuth("Contraseña incorrecta.");
  delete todos[s.email];
  localStorage.removeItem(`sistemon.correos.${s.email}`);
  guardarUsuarios(todos);
  cerrarSesion(false);
}

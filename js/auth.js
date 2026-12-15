// Cuentas y sesiones en la nube (Supabase Auth + base de datos con RLS).
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_CLAVE } from "./config.js";

// Se guarda antes de crear el cliente, porque Supabase limpia el "#..." de la URL al leerlo.
export const HASH_INICIAL = location.hash;

const K_RECORDAR = "sistemon.recordar";
const K_ACTIVIDAD = "sistemon.actividad";
const K_INICIO = "sistemon.inicio";
export const INACTIVIDAD_MS = 15 * 60 * 1000;
export const RECORDAR_MS = 7 * 24 * 3600 * 1000;

// "Recordarme": la sesión va a localStorage (sobrevive al cerrar el navegador);
// si no, a sessionStorage (se borra al cerrar la pestaña).
const recordando = () => localStorage.getItem(K_RECORDAR) === "1";
const almacen = () => (recordando() ? localStorage : sessionStorage);
const storage = {
  getItem: (k) => almacen().getItem(k),
  setItem: (k, v) => almacen().setItem(k, v),
  removeItem: (k) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};

export const sb = createClient(SUPABASE_URL, SUPABASE_CLAVE, {
  auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
});

const BASE = new URL(".", location.href).href;
export const correoValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || "").trim());

class ErrorAuth extends Error {}

export function traducirError(e) {
  const m = String(e?.message || e || "");
  if (e?.status === 429 || /rate limit|too many/i.test(m)) return "Demasiados intentos. Espera unos minutos y vuelve a probar.";
  if (/invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
  if (/email not confirmed/i.test(m)) return "Todavía no has confirmado tu correo. Revisa tu bandeja de entrada.";
  if (/already registered|already exists/i.test(m)) return "Ya existe una cuenta con ese correo.";
  if (/password should be|weak password/i.test(m)) return "La contraseña no es suficientemente segura.";
  if (/same.*password|different from the old/i.test(m)) return "La nueva contraseña debe ser distinta de la actual.";
  if (/invalid.*(totp|code)|code.*invalid|expired/i.test(m)) return "El código no es correcto o ha caducado.";
  if (/failed to fetch|network/i.test(m)) return "No hay conexión con el servidor. Revisa tu internet.";
  return m || "Ha ocurrido un error inesperado.";
}

function navegador() {
  const ua = navigator.userAgent;
  const nav = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const so = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS"
    : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return so ? `${nav} · ${so}` : nav;
}

async function evento(tipo, ok = true) {
  try { await sb.from("actividad").insert({ tipo, ok, dispositivo: navegador() }); } catch {}
}

async function nivel() {
  const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  return data || {};
}

function marcarInicio() {
  const ahora = String(Date.now());
  almacen().setItem(K_INICIO, ahora);
  almacen().setItem(K_ACTIVIDAD, ahora);
}

// ---------- Registro e inicio de sesión ----------
export async function registrar({ nombre, email, password }) {
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { nombre: nombre.trim() }, emailRedirectTo: `${BASE}login.html` },
  });
  if (error) throw new ErrorAuth(traducirError(error));
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new ErrorAuth("Ya existe una cuenta con ese correo.");
  }
  if (data.session) marcarInicio();
  return { confirmar: !data.session };
}

export async function iniciarSesion(email, password, recordar) {
  // Elegir dónde se guarda la sesión ANTES de crearla.
  localStorage.setItem(K_RECORDAR, recordar ? "1" : "0");
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    if (/email not confirmed/i.test(error.message)) return { estado: "sin-confirmar" };
    if (error.status === 429) return { estado: "bloqueado" };
    return { estado: "error", mensaje: traducirError(error) };
  }
  marcarInicio();
  const n = await nivel();
  if (n.nextLevel === "aal2" && n.currentLevel !== "aal2") return { estado: "2fa" };
  await evento(recordar ? "Inicio de sesión (recordado)" : "Inicio de sesión");
  return { estado: "ok" };
}

export async function reenviarConfirmacion(email) {
  const { error } = await sb.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: `${BASE}login.html` } });
  if (error) throw new ErrorAuth(traducirError(error));
}

export async function hay2faPendiente() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return false;
  const n = await nivel();
  return n.nextLevel === "aal2" && n.currentLevel !== "aal2";
}

export async function cancelar2fa() {
  await sb.auth.signOut({ scope: "local" });
}

export async function verificar2fa(codigo) {
  const { data } = await sb.auth.mfa.listFactors();
  const factor = data?.totp?.[0];
  if (!factor) return { estado: "error", mensaje: "No hay verificación en dos pasos configurada." };
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo });
  if (error) return { estado: error.status === 429 ? "bloqueado" : "error", mensaje: traducirError(error) };
  marcarInicio();
  await evento("Inicio de sesión (con 2FA)");
  return { estado: "ok" };
}

// ---------- Recuperar contraseña por correo ----------
export async function pedirRestablecimiento(email) {
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${BASE}login.html` });
  if (error && error.status === 429) throw new ErrorAuth(traducirError(error));
  // Por seguridad no se revela si el correo tiene cuenta.
}

export const vieneDeRecuperacion = () => /type=recovery/.test(HASH_INICIAL);

export function alEntrarEnRecuperacion(fn) {
  sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") fn(); });
}

export async function guardarNuevaPassword(password) {
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new ErrorAuth(traducirError(error));
  await evento("Contraseña restablecida por correo");
  await sb.auth.signOut({ scope: "local" });
}

// ---------- Sesión ----------
export async function sesionActual() {
  const { data } = await sb.auth.getSession();
  const session = data.session;
  if (!session) return null;
  const n = await nivel();
  if (n.nextLevel === "aal2" && n.currentLevel !== "aal2") return null; // falta el segundo paso
  const recordar = recordando();
  const inicio = Number(almacen().getItem(K_INICIO)) || Date.now();
  const actividad = Number(almacen().getItem(K_ACTIVIDAD)) || Date.now();
  const limite = recordar ? inicio + RECORDAR_MS : actividad + INACTIVIDAD_MS;
  if (Date.now() > limite) {
    await sb.auth.signOut({ scope: "local" });
    return null;
  }
  return { session, recordar, inicio, limite };
}

export const limiteSesion = (s) => s.limite;

export async function renovarActividad() {
  const s = await sesionActual();
  if (!s) return null;
  almacen().setItem(K_ACTIVIDAD, String(Date.now()));
  return s;
}

export function alCerrarseLaSesion(fn) {
  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") fn(); });
}

export async function cerrarSesion() {
  await evento("Cierre de sesión");
  await sb.auth.signOut({ scope: "local" });
}

export async function cerrarTodasLasSesiones() {
  await evento("Todas las sesiones cerradas");
  await sb.auth.signOut({ scope: "global" });
}

// ---------- Datos y acciones con la sesión iniciada ----------
export async function datosUsuario() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) throw new ErrorAuth("Tu sesión ha terminado.");
  const [perfil, factores, actividad] = await Promise.all([
    sb.from("perfiles").select("nombre, creado").eq("id", user.id).maybeSingle(),
    sb.auth.mfa.listFactors(),
    sb.from("actividad").select("tipo, ok, dispositivo, fecha").order("fecha", { ascending: false }).limit(25),
  ]);
  const historial = (actividad.data || []).map((h) => ({ ...h, fecha: Date.parse(h.fecha) }));
  const inicios = historial.filter((h) => h.tipo.startsWith("Inicio de sesión"));
  const cambio = historial.find((h) => /Contraseña (cambiada|restablecida)/.test(h.tipo));
  const nombre = perfil.data?.nombre || user.user_metadata?.nombre || user.email.split("@")[0];
  return {
    id: user.id,
    nombre,
    email: user.email,
    creado: Date.parse(user.created_at),
    correoConfirmado: !!user.email_confirmed_at,
    accesoAnterior: inicios[1]?.fecha || null,
    passwordCambiada: cambio?.fecha || Date.parse(user.created_at),
    tiene2fa: (factores.data?.totp || []).length > 0,
    historial,
  };
}

async function comprobarPassword(password) {
  const { data, error } = await sb.rpc("verificar_password", { p: password });
  if (error) throw new ErrorAuth(traducirError(error));
  if (!data) throw new ErrorAuth("La contraseña no es correcta.");
}

export async function cambiarPassword(actual, nueva) {
  await comprobarPassword(actual);
  if (actual === nueva) throw new ErrorAuth("La nueva contraseña debe ser distinta de la actual.");
  const { error } = await sb.auth.updateUser({ password: nueva });
  if (error) throw new ErrorAuth(traducirError(error));
  await evento("Contraseña cambiada");
  await sb.auth.signOut({ scope: "others" }); // cierra las demás sesiones
}

export async function prepararTotp() {
  // Quita intentos anteriores sin terminar.
  const { data: lista } = await sb.auth.mfa.listFactors();
  for (const f of lista?.all || []) {
    if (f.factor_type === "totp" && f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `SISTEMON ${Date.now()}` });
  if (error) throw new ErrorAuth(traducirError(error));
  return { factorId: data.id, clave: data.totp.secret, uri: data.totp.uri, qr: data.totp.qr_code };
}

export async function confirmarTotp(factorId, codigo) {
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: codigo });
  if (error) throw new ErrorAuth("El código no coincide. Revisa la hora de tu teléfono e inténtalo de nuevo.");
  await evento("Verificación en dos pasos activada");
}

export async function cancelarTotp(factorId) {
  if (factorId) await sb.auth.mfa.unenroll({ factorId });
}

export async function desactivarTotp(password) {
  await comprobarPassword(password);
  const { data } = await sb.auth.mfa.listFactors();
  for (const f of data?.totp || []) {
    const { error } = await sb.auth.mfa.unenroll({ factorId: f.id });
    if (error) throw new ErrorAuth(traducirError(error));
  }
  await evento("Verificación en dos pasos desactivada");
}

export async function eliminarCuenta(password) {
  const { data, error } = await sb.rpc("eliminar_mi_cuenta", { p: password });
  if (error) throw new ErrorAuth(traducirError(error));
  if (!data) throw new ErrorAuth("La contraseña no es correcta.");
  await sb.auth.signOut({ scope: "local" });
}

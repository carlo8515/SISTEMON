// Funciones criptográficas puras (sin DOM): se usan en el navegador y en las pruebas de Node.
const enc = new TextEncoder();

export const aleatorio = (n) => crypto.getRandomValues(new Uint8Array(n));

export const bytesAHex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export function hexABytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

// Comparación en tiempo constante para no filtrar información por tiempos.
export function igualdadSegura(a, b) {
  a = String(a);
  b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function sha256Hex(texto) {
  return bytesAHex(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(texto))));
}

// Contraseñas: PBKDF2-SHA256 con sal aleatoria y muchas iteraciones.
export async function hashPassword(password, salHex, iteraciones) {
  const clave = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: hexABytes(salHex), iterations: iteraciones },
    clave,
    256
  );
  return bytesAHex(new Uint8Array(bits));
}

// ---------- Base32 (RFC 4648), formato de las claves de Google Authenticator ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Codificar(bytes) {
  let bits = 0, valor = 0, out = "";
  for (const b of bytes) {
    valor = ((valor << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += B32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(valor << (5 - bits)) & 31];
  return out;
}

export function base32Decodificar(texto) {
  const limpio = texto.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0, valor = 0;
  const out = [];
  for (const c of limpio) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error("Clave Base32 inválida");
    valor = ((valor << 5) | i) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

// ---------- Códigos de un solo uso: HOTP (RFC 4226) y TOTP (RFC 6238) ----------
export async function hotp(claveBytes, contador, digitos = 6) {
  const buf = new ArrayBuffer(8);
  const vista = new DataView(buf);
  vista.setUint32(0, Math.floor(contador / 2 ** 32));
  vista.setUint32(4, contador >>> 0);
  const clave = await crypto.subtle.importKey("raw", claveBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", clave, buf));
  const o = h[h.length - 1] & 15;
  const num = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(num % 10 ** digitos).padStart(digitos, "0");
}

export const PASO_TOTP_MS = 30000;

export function totp(claveB32, tiempoMs = Date.now(), digitos = 6) {
  return hotp(base32Decodificar(claveB32), Math.floor(tiempoMs / PASO_TOTP_MS), digitos);
}

// Devuelve el paso de tiempo que coincide (para impedir reutilizar un código) o -1.
export async function verificarTotp(claveB32, codigo, tiempoMs = Date.now(), ventana = 1) {
  const paso = Math.floor(tiempoMs / PASO_TOTP_MS);
  const clave = base32Decodificar(claveB32);
  for (let d = -ventana; d <= ventana; d++) {
    if (igualdadSegura(await hotp(clave, paso + d), codigo)) return paso + d;
  }
  return -1;
}

// ---------- Fuerza de la contraseña ----------
const COMUNES = [
  "123456", "password", "contraseña", "contrasena", "qwerty", "abc123", "111111", "123123",
  "admin", "letmein", "iloveyou", "000000", "sistemon", "bienvenido", "hola123", "teamo", "passw0rd",
];
const ETIQUETAS = ["Muy débil", "Débil", "Aceptable", "Fuerte", "Muy fuerte"];

export function evaluarFuerza(p, extras = []) {
  const requisitos = {
    largo: p.length >= 10,
    mayus: /[A-ZÁÉÍÓÚÑÜ]/.test(p),
    minus: /[a-záéíóúñü]/.test(p),
    numero: /\d/.test(p),
    simbolo: /[^A-Za-z0-9ÁÉÍÓÚÑÜáéíóúñü]/.test(p),
  };
  let alfabeto = 0;
  if (requisitos.minus) alfabeto += 26;
  if (requisitos.mayus) alfabeto += 26;
  if (requisitos.numero) alfabeto += 10;
  if (requisitos.simbolo) alfabeto += 33;
  const variedad = Math.min(1, new Set(p).size / Math.max(4, p.length * 0.6));
  let bits = p.length * Math.log2(alfabeto || 1) * variedad;

  const baja = p.toLowerCase();
  const personales = extras.flatMap((e) => String(e || "").toLowerCase().split(/[\s@._-]+/)).filter((e) => e.length >= 3);
  let sugerencia = "";
  if (COMUNES.some((c) => baja.includes(c))) {
    bits = Math.min(bits, 20);
    sugerencia = "Contiene una contraseña muy común";
  } else if (personales.some((e) => baja.includes(e))) {
    bits = Math.min(bits, 25);
    sugerencia = "No uses tu nombre ni tu correo";
  } else if (/(.)\1{2,}/.test(p)) {
    bits -= 10;
    sugerencia = "Evita repetir el mismo carácter";
  } else if (/abc|bcd|cde|123|234|345|456|567|678|789|qwe|asd|zxc/i.test(p)) {
    bits -= 8;
    sugerencia = "Evita secuencias como 123 o abc";
  }

  const puntos = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  const valida = Object.values(requisitos).every(Boolean) && puntos >= 3;
  if (!sugerencia && !valida) {
    sugerencia = !requisitos.largo ? "Usa al menos 10 caracteres" : "Mezcla más tipos de caracteres";
  }
  return { puntos, etiqueta: ETIQUETAS[puntos], requisitos, valida, sugerencia };
}

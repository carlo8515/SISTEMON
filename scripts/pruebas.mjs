// Pruebas de js/cripto.js con los vectores oficiales de los RFC.
import assert from "node:assert/strict";
import {
  hotp, totp, verificarTotp, base32Codificar, base32Decodificar, hashPassword, igualdadSegura,
  evaluarFuerza, sha256Hex, bytesAHex, hexABytes,
} from "../js/cripto.js";

const pruebas = [];
const prueba = (nombre, fn) => pruebas.push([nombre, fn]);
const enc = new TextEncoder();
const SECRETO_RFC = enc.encode("12345678901234567890");

prueba("HOTP coincide con RFC 4226", async () => {
  const esperados = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
  for (let i = 0; i < esperados.length; i++) assert.equal(await hotp(SECRETO_RFC, i), esperados[i]);
});

prueba("TOTP coincide con RFC 6238 (SHA-1, 8 dígitos)", async () => {
  const b32 = base32Codificar(SECRETO_RFC);
  const casos = [[59, "94287082"], [1111111109, "07081804"], [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"]];
  for (const [seg, codigo] of casos) assert.equal(await totp(b32, seg * 1000, 8), codigo);
});

prueba("verificarTotp acepta ±1 paso y rechaza códigos viejos", async () => {
  const b32 = base32Codificar(SECRETO_RFC);
  const ahora = 1111111109 * 1000;
  const codigo = await totp(b32, ahora);
  assert.ok((await verificarTotp(b32, codigo, ahora + 30000)) >= 0);
  assert.equal(await verificarTotp(b32, codigo, ahora + 120000), -1);
  assert.equal(await verificarTotp(b32, "000000", ahora), -1);
});

prueba("Base32 ida y vuelta (RFC 4648)", () => {
  assert.equal(base32Codificar(enc.encode("foobar")), "MZXW6YTBOI");
  assert.equal(new TextDecoder().decode(base32Decodificar("MZXW 6YTB OI")), "foobar");
  assert.throws(() => base32Decodificar("¡mal!"));
});

prueba("PBKDF2 coincide con vector conocido y depende de la sal", async () => {
  // PBKDF2-HMAC-SHA256("password", "salt", 1) — vector de RFC 7914 / pruebas estándar
  const h = await hashPassword("password", bytesAHex(enc.encode("salt")), 1);
  assert.equal(h, "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b");
  const a = await hashPassword("Clave#Segura1", "aa".repeat(16), 1000);
  const b = await hashPassword("Clave#Segura1", "bb".repeat(16), 1000);
  assert.notEqual(a, b);
});

prueba("SHA-256 y utilidades hex", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(bytesAHex(hexABytes("00ff10")), "00ff10");
  assert.ok(igualdadSegura("abc", "abc"));
  assert.ok(!igualdadSegura("abc", "abd"));
  assert.ok(!igualdadSegura("abc", "abcd"));
});

prueba("Fuerza de contraseña", () => {
  assert.equal(evaluarFuerza("123456").valida, false);
  assert.equal(evaluarFuerza("Password123!").valida, false); // contiene una contraseña común
  assert.equal(evaluarFuerza("Corto1!").requisitos.largo, false);
  assert.equal(evaluarFuerza("Maria.Gato#2024", ["Maria Lopez", "mlopez@correo.com"]).valida, false); // usa el nombre
  assert.equal(evaluarFuerza("Lopez.Tren#2024", ["Ana Lopez"]).valida, false); // usa el apellido
  const buena = evaluarFuerza("Tr0pical!Mango-Rio");
  assert.equal(buena.valida, true);
  assert.ok(buena.puntos >= 3);
});

let fallos = 0;
for (const [nombre, fn] of pruebas) {
  try {
    await fn();
    console.log(`  ✓ ${nombre}`);
  } catch (e) {
    fallos++;
    console.log(`  ✗ ${nombre}\n    ${e.message}`);
  }
}
if (fallos) {
  console.log(`${fallos} prueba(s) fallida(s)`);
  process.exit(1);
}
console.log(`✅ ${pruebas.length} pruebas superadas`);

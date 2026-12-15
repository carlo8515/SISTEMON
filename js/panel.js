import * as auth from "./auth.js";
import {
  conCarga, conectarOjos, conectarMedidor, conectarOtp, mostrarAviso, ocultarAviso, formatearTiempo,
  formatearFecha, descargarTexto, copiar, textoCodigos, pintarCodigos,
} from "./ui.js";
import { particulas, focoDeLuz, ondas, contar } from "./efectos.js";

const id = (x) => document.getElementById(x);
const irAlLogin = (motivo) => location.replace(`login.html?motivo=${motivo}`);

// Página protegida: sin sesión válida no se muestra nada.
if (!auth.sesionActual()) irAlLogin("expirada");
else iniciar();

function iniciar() {
  document.body.classList.remove("verificando");
  particulas(document.getElementById("particulas"), { maximo: 70 });
  focoDeLuz(document.querySelectorAll(".tarjeta"));
  ondas();
  document.querySelectorAll(".panel .tarjeta").forEach((t, i) => { t.style.animationDelay = `${i * 70}ms`; });
  conectarOjos();
  pintar();
  vigilarSesion();
}

let toastTimer;
function toast(texto) {
  const t = id("toast");
  t.textContent = texto;
  t.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("visible"), 3000);
}

function iniciales(nombre) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
}

function saludoPorHora() {
  const h = new Date().getHours();
  return h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
}

function pintar() {
  const d = auth.datosUsuario();
  const s = auth.sesionActual();
  id("saludo").textContent = `${saludoPorHora()}, ${d.nombre.split(" ")[0]}`;
  id("subtitulo").textContent = d.accesoAnterior
    ? `Tu último acceso fue el ${formatearFecha(d.accesoAnterior)}.`
    : "Es tu primer acceso. ¡Bienvenido a SISTEMON!";
  id("avatar").textContent = iniciales(d.nombre);
  id("dato-nombre").textContent = d.nombre;
  id("dato-email").textContent = d.email;
  id("dato-creada").textContent = formatearFecha(d.creado);
  id("dato-anterior").textContent = formatearFecha(d.accesoAnterior);
  id("dato-password").textContent = formatearFecha(d.passwordCambiada);

  id("sesion-tipo").textContent = s.recordar ? "Recordada (7 días)" : "Temporal";
  id("sesion-inicio").textContent = formatearFecha(s.inicio);
  id("sesion-nota").textContent = s.recordar
    ? "Esta sesión se mantiene aunque cierres el navegador."
    : `Se cerrará tras ${auth.INACTIVIDAD_MS / 60000} minutos sin actividad o al cerrar el navegador.`;

  // 2FA
  const insignia2fa = id("insignia-2fa");
  insignia2fa.textContent = d.tiene2fa ? "Activada" : "Desactivada";
  insignia2fa.className = `insignia ${d.tiene2fa ? "insignia-ok" : "insignia-no"}`;
  const acciones = id("2fa-acciones");
  acciones.replaceChildren();
  if (!id("2fa-config").hidden) {
    // configurando: sin botones
  } else if (d.tiene2fa) {
    acciones.append(boton("Desactivar", "boton boton-peligro boton-chico", desactivar2fa));
  } else {
    acciones.append(boton("Activar verificación en dos pasos", "boton boton-primario boton-chico", empezar2fa));
  }

  const insigniaCod = id("insignia-codigos");
  insigniaCod.textContent = `${d.codigosRestantes} de 8 disponibles`;
  insigniaCod.className = `insignia ${d.codigosRestantes >= 3 ? "insignia-ok" : "insignia-no"}`;

  pintarPuntaje(d);
  pintarActividad(d.historial);
}

function boton(texto, clase, accion) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = clase;
  b.textContent = texto;
  b.addEventListener("click", accion);
  return b;
}

function pintarPuntaje(d) {
  const dias = (Date.now() - d.passwordCambiada) / 86400000;
  const criterios = [
    [true, 40, "Contraseña segura y cifrada"],
    [d.tiene2fa, 35, "Verificación en dos pasos"],
    [d.codigosRestantes >= 3, 15, "Códigos de recuperación disponibles"],
    [dias < 180, 10, "Contraseña cambiada en los últimos 6 meses"],
  ];
  const total = criterios.reduce((s, [ok, p]) => s + (ok ? p : 0), 0);
  const anillo = id("anillo");
  anillo.style.setProperty("--p", total);
  anillo.style.setProperty("--color-anillo", total >= 85 ? "var(--ok)" : total >= 60 ? "var(--alerta)" : "var(--error)");
  contar(id("anillo-valor"), total, 1000);
  id("consejos").replaceChildren(
    ...criterios.map(([ok, , texto]) => {
      const li = document.createElement("li");
      li.textContent = `${ok ? "✓" : "○"} ${texto}`;
      if (ok) li.className = "hecho";
      return li;
    })
  );
}

function pintarActividad(historial) {
  const filas = historial.map((h) => {
    const tr = document.createElement("tr");
    const evento = document.createElement("td");
    const punto = document.createElement("span");
    punto.className = h.ok ? "punto" : "punto mal";
    evento.append(punto, h.tipo);
    const fecha = document.createElement("td");
    fecha.textContent = formatearFecha(h.fecha);
    const disp = document.createElement("td");
    disp.textContent = h.dispositivo;
    tr.append(evento, fecha, disp);
    return tr;
  });
  id("actividad").replaceChildren(...filas);
}

// ---------- Sesión: cuenta atrás, inactividad y otras pestañas ----------
function vigilarSesion() {
  let ultimaRenovacion = 0;
  const actividad = () => {
    if (Date.now() - ultimaRenovacion > 15000) {
      ultimaRenovacion = Date.now();
      if (!auth.renovarActividad()) irAlLogin("expirada");
    }
  };
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach((ev) =>
    addEventListener(ev, actividad, { passive: true })
  );

  const tic = () => {
    const s = auth.sesionActual();
    if (!s) return irAlLogin("expirada");
    const resta = auth.limiteSesion(s) - Date.now();
    const total = s.recordar ? auth.RECORDAR_MS : auth.INACTIVIDAD_MS;
    id("sesion-resta").textContent = formatearTiempo(resta);
    id("reloj-mini").textContent = `⏱ ${formatearTiempo(resta)}`;
    id("sesion-barra").style.width = `${Math.max(0, Math.min(100, (resta / total) * 100))}%`;
    if (!s.recordar && resta < 60000) id("reloj-mini").style.color = "var(--alerta)";
    else id("reloj-mini").style.color = "";
  };
  tic();
  setInterval(tic, 1000);

  // Si se cierra sesión en otra pestaña, esta también sale.
  addEventListener("storage", () => { if (!auth.sesionActual()) irAlLogin("salida"); });
}

id("salir").addEventListener("click", () => {
  auth.cerrarSesion();
  irAlLogin("salida");
});

id("cerrar-todas").addEventListener("click", () => {
  auth.cerrarTodasLasSesiones();
  irAlLogin("todas");
});

// ---------- Diálogo de confirmación con contraseña ----------
function pedirPassword({ titulo, texto, textoBoton = "Confirmar", peligro = false, confirmarEliminar = false, accion }) {
  const dlg = id("dialogo");
  id("dialogo-titulo").textContent = titulo;
  id("dialogo-texto").textContent = texto;
  id("dialogo-password").value = "";
  id("dialogo-confirmacion").value = "";
  id("dialogo-extra").hidden = !confirmarEliminar;
  const aceptar = id("dialogo-aceptar");
  aceptar.textContent = textoBoton;
  aceptar.className = `boton boton-chico ${peligro ? "boton-peligro" : "boton-primario"}`;
  ocultarAviso(id("dialogo-aviso"));

  const form = id("dialogo-form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (confirmarEliminar && id("dialogo-confirmacion").value.trim() !== "ELIMINAR") {
      return mostrarAviso(id("dialogo-aviso"), "error", "Escribe ELIMINAR para confirmar.");
    }
    try {
      await conCarga(aceptar, () => accion(id("dialogo-password").value));
      dlg.close();
    } catch (err) {
      mostrarAviso(id("dialogo-aviso"), "error", err.message);
      id("dialogo-password").select();
    }
  };
  id("dialogo-cancelar").onclick = () => dlg.close();
  dlg.showModal();
  id("dialogo-password").focus();
}

// ---------- Verificación en dos pasos ----------
let claveEnCurso = null;
const otp2fa = conectarOtp(id("2fa-otp"), () => id("2fa-form").requestSubmit());

function empezar2fa() {
  const { clave, uri } = auth.prepararTotp();
  claveEnCurso = clave;
  id("2fa-clave").textContent = clave.match(/.{1,4}/g).join(" ");
  id("2fa-enlace").href = uri;
  id("2fa-config").hidden = false;
  ocultarAviso(id("2fa-aviso"));
  pintar();
  otp2fa.limpiar();
}

function cancelar2fa() {
  claveEnCurso = null;
  id("2fa-config").hidden = true;
  pintar();
}

id("2fa-copiar").addEventListener("click", (e) => copiar(claveEnCurso, e.currentTarget));
id("2fa-cancelar").addEventListener("click", cancelar2fa);
id("2fa-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const codigo = otp2fa.valor();
  if (codigo.length !== 6) return mostrarAviso(id("2fa-aviso"), "error", "Escribe los 6 dígitos.");
  try {
    await conCarga(id("2fa-confirmar"), () => auth.confirmarTotp(claveEnCurso, codigo));
    cancelar2fa();
    toast("✓ Verificación en dos pasos activada");
  } catch (err) {
    otp2fa.sacudir();
    otp2fa.limpiar();
    mostrarAviso(id("2fa-aviso"), "error", err.message);
  }
});

function desactivar2fa() {
  pedirPassword({
    titulo: "Desactivar verificación en dos pasos",
    texto: "Tu cuenta quedará protegida solo con la contraseña.",
    textoBoton: "Desactivar",
    peligro: true,
    accion: async (pw) => {
      await auth.desactivarTotp(pw);
      pintar();
      toast("Verificación en dos pasos desactivada");
    },
  });
}

// ---------- Códigos de recuperación ----------
let codigosMostrados = [];
id("codigos-regenerar").addEventListener("click", () =>
  pedirPassword({
    titulo: "Generar códigos nuevos",
    texto: "Los códigos anteriores dejarán de funcionar.",
    textoBoton: "Generar",
    accion: async (pw) => {
      codigosMostrados = await auth.regenerarCodigos(pw);
      pintarCodigos(id("codigos-lista"), codigosMostrados);
      id("codigos-nuevos").hidden = false;
      pintar();
      toast("✓ Códigos nuevos generados. Guárdalos ahora.");
    },
  })
);
id("codigos-copiar").addEventListener("click", (e) => copiar(codigosMostrados.join("\n"), e.currentTarget));
id("codigos-descargar").addEventListener("click", () =>
  descargarTexto("sistemon-codigos-recuperacion.txt", textoCodigos(codigosMostrados, auth.datosUsuario().email))
);
id("codigos-ocultar").addEventListener("click", () => {
  codigosMostrados = [];
  id("codigos-lista").replaceChildren();
  id("codigos-nuevos").hidden = true;
});

// ---------- Cambiar contraseña ----------
const fuerzaNueva = conectarMedidor(id("password-nueva"), id("password-medidor"), () => {
  try {
    const d = auth.datosUsuario();
    return [d.nombre, d.email];
  } catch {
    return [];
  }
});
id("form-password").addEventListener("submit", async (e) => {
  e.preventDefault();
  const av = id("password-aviso");
  const fuerza = fuerzaNueva();
  if (!id("password-actual").value) return mostrarAviso(av, "error", "Escribe tu contraseña actual.");
  if (!fuerza.valida) return mostrarAviso(av, "error", `La nueva contraseña no es suficientemente segura. ${fuerza.sugerencia || ""}`);
  if (id("password-nueva").value !== id("password-confirmar").value) return mostrarAviso(av, "error", "Las contraseñas nuevas no coinciden.");
  try {
    await conCarga(id("password-boton"), () => auth.cambiarPassword(id("password-actual").value, id("password-nueva").value));
    e.target.reset();
    id("password-nueva").dispatchEvent(new Event("input"));
    mostrarAviso(av, "ok", "Contraseña actualizada. Las demás sesiones se han cerrado.");
    pintar();
  } catch (err) {
    mostrarAviso(av, "error", err.message);
  }
});

// ---------- Eliminar cuenta ----------
id("eliminar").addEventListener("click", () =>
  pedirPassword({
    titulo: "Eliminar cuenta",
    texto: "Se borrarán tu cuenta y su actividad. Esta acción no se puede deshacer.",
    textoBoton: "Eliminar definitivamente",
    peligro: true,
    confirmarEliminar: true,
    accion: async (pw) => {
      await auth.eliminarCuenta(pw);
      irAlLogin("eliminada");
    },
  })
);

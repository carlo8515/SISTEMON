// Redactar y enviar correos con la cuenta del propio usuario (Gmail, Outlook o app de correo).
import * as auth from "./auth.js";
import { formatearTiempo, formatearFecha, vigilarSesion, mostrarAviso, ocultarAviso, copiar } from "./ui.js";
import { particulas, focoDeLuz, ondas } from "./efectos.js";

const id = (x) => document.getElementById(x);
const irAlLogin = (motivo) => location.replace(`login.html${motivo ? `?motivo=${motivo}` : ""}`);
const esCorreo = (e) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/.test(e);

if (!auth.sesionActual()) irAlLogin();
else iniciar();

function iniciar() {
  document.body.classList.remove("verificando");
  particulas(id("particulas"), { maximo: 60 });
  focoDeLuz(document.querySelectorAll(".tarjeta"));
  ondas();

  const usuario = auth.datosUsuario();
  const CLAVE = `sistemon.correos.${usuario.email}`;
  const leer = () => JSON.parse(localStorage.getItem(CLAVE) || '{"historial":[],"borrador":null}');
  const guardar = (d) => localStorage.setItem(CLAVE, JSON.stringify(d));
  const primerNombre = usuario.nombre.split(" ")[0];

  id("avatar").textContent = usuario.nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
  vigilarSesion(auth, (s, resta) => { id("reloj-mini").textContent = `⏱ ${formatearTiempo(resta)}`; }, irAlLogin);
  id("salir").addEventListener("click", () => { auth.cerrarSesion(); irAlLogin("salida"); });

  let toastTimer;
  const toast = (t) => {
    id("toast").textContent = t;
    id("toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => id("toast").classList.remove("visible"), 3000);
  };

  // ---------- Destinatarios en "chips" ----------
  function crearCampoChips(contenedor, entrada) {
    let lista = [];
    const pintar = () => {
      contenedor.querySelectorAll(".chip").forEach((c) => c.remove());
      for (const correo of lista) {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = correo;
        const x = document.createElement("button");
        x.type = "button";
        x.textContent = "×";
        x.setAttribute("aria-label", `Quitar ${correo}`);
        x.addEventListener("click", () => { lista = lista.filter((c) => c !== correo); pintar(); cambio(); });
        chip.append(x);
        contenedor.insertBefore(chip, entrada);
      }
    };
    const añadir = (texto) => {
      let invalidos = [];
      for (const parte of texto.split(/[\s,;]+/).map((p) => p.trim().toLowerCase()).filter(Boolean)) {
        if (!esCorreo(parte)) invalidos.push(parte);
        else if (!lista.includes(parte)) lista.push(parte);
      }
      entrada.value = invalidos.join(", ");
      entrada.setAttribute("aria-invalid", invalidos.length ? "true" : "false");
      pintar();
      cambio();
      return invalidos.length === 0;
    };
    entrada.addEventListener("keydown", (e) => {
      if (["Enter", ",", ";"].includes(e.key)) { e.preventDefault(); añadir(entrada.value); }
      if (e.key === "Backspace" && !entrada.value && lista.length) { lista.pop(); pintar(); cambio(); }
    });
    entrada.addEventListener("blur", () => entrada.value && añadir(entrada.value));
    entrada.addEventListener("paste", (e) => { e.preventDefault(); añadir(e.clipboardData.getData("text")); });
    contenedor.addEventListener("click", (e) => { if (e.target === contenedor) entrada.focus(); });
    return {
      añadir,
      valor: () => [...lista],
      fijar: (l) => { lista = [...l]; pintar(); },
      confirmarPendiente: () => !entrada.value.trim() || añadir(entrada.value),
    };
  }
  const para = crearCampoChips(id("para-chips"), id("para-entrada"));
  const cc = crearCampoChips(id("cc-chips"), id("cc-entrada"));

  // ---------- Plantillas ----------
  const PLANTILLAS = {
    "En blanco": { asunto: "", mensaje: "" },
    Saludo: { asunto: "Hola", mensaje: `Hola,\n\nEspero que estés muy bien.\n\n\n\nUn saludo,\n${usuario.nombre}` },
    Seguimiento: { asunto: "Seguimiento", mensaje: `Hola,\n\nTe escribo para dar seguimiento a nuestra última conversación. ¿Tienes alguna novedad?\n\nQuedo atento a tu respuesta.\n\nUn saludo,\n${usuario.nombre}` },
    Reunión: { asunto: "Propuesta de reunión", mensaje: `Hola,\n\n¿Te parece bien que nos reunamos para hablar del tema?\n\nPropuesta:\n• Día: \n• Hora: \n• Lugar / enlace: \n\nConfírmame si te viene bien.\n\nUn saludo,\n${usuario.nombre}` },
    Recordatorio: { asunto: "Recordatorio", mensaje: `Hola,\n\nTe recuerdo amablemente que \n\nGracias de antemano.\n\nUn saludo,\n${usuario.nombre}` },
    Agradecimiento: { asunto: "¡Gracias!", mensaje: `Hola,\n\nQuería darte las gracias por tu ayuda. Lo valoro mucho.\n\nUn abrazo,\n${usuario.nombre}` },
  };
  for (const nombre of Object.keys(PLANTILLAS)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "plantilla";
    b.textContent = nombre;
    b.addEventListener("click", () => {
      const p = PLANTILLAS[nombre];
      const hayTexto = id("asunto").value || id("mensaje").value;
      if (hayTexto && !confirm("Se reemplazará el asunto y el mensaje actuales. ¿Continuar?")) return;
      id("asunto").value = p.asunto;
      id("mensaje").value = p.mensaje;
      document.querySelectorAll(".plantilla").forEach((x) => x.classList.toggle("activa", x === b));
      cambio();
      id("mensaje").focus();
    });
    id("plantillas").append(b);
  }

  // ---------- Borrador automático ----------
  let temporizador;
  function cambio() {
    id("contador").textContent = `${id("mensaje").value.length} caracteres`;
    clearTimeout(temporizador);
    id("borrador-estado").textContent = "Guardando…";
    temporizador = setTimeout(() => {
      const d = leer();
      d.borrador = { para: para.valor(), cc: cc.valor(), asunto: id("asunto").value, mensaje: id("mensaje").value };
      guardar(d);
      id("borrador-estado").textContent = "✓ Borrador guardado";
    }, 500);
  }
  id("asunto").addEventListener("input", cambio);
  id("mensaje").addEventListener("input", cambio);

  function cargar(b) {
    para.fijar(b.para || []);
    cc.fijar(b.cc || []);
    id("asunto").value = b.asunto || "";
    id("mensaje").value = b.mensaje || "";
    id("contador").textContent = `${id("mensaje").value.length} caracteres`;
  }
  const inicial = leer().borrador;
  if (inicial) { cargar(inicial); id("borrador-estado").textContent = "✓ Borrador recuperado"; }
  const paraUrl = new URLSearchParams(location.search).get("para");
  if (paraUrl) para.añadir(paraUrl);

  // ---------- Enviar ----------
  function enlace(servicio, d) {
    const q = encodeURIComponent;
    if (servicio === "gmail") {
      return `https://mail.google.com/mail/?view=cm&fs=1&to=${q(d.para.join(","))}&cc=${q(d.cc.join(","))}&su=${q(d.asunto)}&body=${q(d.mensaje)}`;
    }
    if (servicio === "outlook") {
      return `https://outlook.live.com/mail/0/deeplink/compose?to=${q(d.para.join(","))}&cc=${q(d.cc.join(","))}&subject=${q(d.asunto)}&body=${q(d.mensaje)}`;
    }
    const partes = [`subject=${q(d.asunto)}`, `body=${q(d.mensaje)}`];
    if (d.cc.length) partes.unshift(`cc=${q(d.cc.join(","))}`);
    return `mailto:${d.para.map(q).join(",")}?${partes.join("&")}`;
  }

  document.querySelectorAll("[data-enviar]").forEach((b) =>
    b.addEventListener("click", () => {
      ocultarAviso(id("aviso"));
      if (!para.confirmarPendiente() || !cc.confirmarPendiente()) {
        return mostrarAviso(id("aviso"), "error", "Hay direcciones de correo que no son válidas. Revísalas.");
      }
      const d = { para: para.valor(), cc: cc.valor(), asunto: id("asunto").value.trim(), mensaje: id("mensaje").value };
      if (!d.para.length) return mostrarAviso(id("aviso"), "error", "Añade al menos un destinatario.");
      if (!d.asunto) return mostrarAviso(id("aviso"), "error", "Escribe un asunto.");
      if (!d.mensaje.trim()) return mostrarAviso(id("aviso"), "error", "El mensaje está vacío.");
      const url = enlace(b.dataset.enviar, d);
      if (b.dataset.enviar === "app" && url.length > 1900) {
        return mostrarAviso(id("aviso"), "alerta", "El mensaje es muy largo para la app de correo. Usa Gmail u Outlook, o copia el mensaje.");
      }
      if (b.dataset.enviar === "app") location.href = url;
      else window.open(url, "_blank", "noopener");

      const datos = leer();
      datos.historial = [{ ...d, servicio: b.textContent, fecha: Date.now() }, ...datos.historial].slice(0, 30);
      datos.borrador = null;
      guardar(datos);
      limpiarFormulario();
      pintarLaterales();
      toast(`✓ Correo abierto en ${b.textContent}. Revísalo y pulsa Enviar allí.`);
    })
  );

  function limpiarFormulario() {
    cargar({});
    document.querySelectorAll(".plantilla").forEach((x) => x.classList.remove("activa"));
    id("borrador-estado").textContent = "";
  }
  id("limpiar").addEventListener("click", () => {
    limpiarFormulario();
    const d = leer();
    d.borrador = null;
    guardar(d);
  });
  id("copiar").addEventListener("click", (e) =>
    copiar(`Asunto: ${id("asunto").value}\n\n${id("mensaje").value}`, e.currentTarget)
  );

  // ---------- Contactos frecuentes e historial ----------
  function pintarLaterales() {
    const { historial } = leer();
    const cuentas = {};
    for (const h of historial) for (const c of [...h.para, ...h.cc]) cuentas[c] = (cuentas[c] || 0) + 1;
    const frecuentes = Object.entries(cuentas).sort((a, b) => b[1] - a[1]).slice(0, 8);

    id("contactos").replaceChildren(...frecuentes.map(([correo, n]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "contacto";
      const inicial = document.createElement("span");
      inicial.className = "avatar";
      inicial.textContent = correo[0].toUpperCase();
      const texto = document.createElement("span");
      texto.textContent = correo;
      const veces = document.createElement("small");
      veces.textContent = `${n}×`;
      b.append(inicial, texto, veces);
      b.title = "Añadir como destinatario";
      b.addEventListener("click", () => { para.añadir(correo); toast(`${correo} añadido`); });
      return b;
    }));
    id("contactos-vacio").hidden = frecuentes.length > 0;
    id("lista-contactos").replaceChildren(...Object.keys(cuentas).map((c) => Object.assign(document.createElement("option"), { value: c })));

    id("historial").replaceChildren(...historial.slice(0, 10).map((h) => {
      const li = document.createElement("li");
      const titulo = document.createElement("strong");
      titulo.textContent = h.asunto;
      const detalle = document.createElement("span");
      detalle.textContent = `Para ${h.para.join(", ")} · ${h.servicio} · ${formatearFecha(h.fecha)}`;
      const reusar = document.createElement("button");
      reusar.type = "button";
      reusar.className = "enlace";
      reusar.textContent = "Reutilizar";
      reusar.addEventListener("click", () => { cargar(h); cambio(); scrollTo({ top: 0, behavior: "smooth" }); });
      li.append(titulo, detalle, reusar);
      return li;
    }));
    id("historial-vacio").hidden = historial.length > 0;
    id("borrar-historial").hidden = historial.length === 0;
  }
  id("borrar-historial").addEventListener("click", () => {
    if (!confirm("¿Borrar el historial de correos enviados?")) return;
    const d = leer();
    d.historial = [];
    guardar(d);
    pintarLaterales();
  });
  pintarLaterales();
}

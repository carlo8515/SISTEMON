// Panel de control: solo se ve con la sesión iniciada. Datos reales desde Supabase.
import * as auth from "./auth.js";
import { formatearTiempo, formatearFecha, vigilarSesion } from "./ui.js";
import { particulas, focoDeLuz, ondas, contar } from "./efectos.js";

const id = (x) => document.getElementById(x);
const irAlLogin = (motivo) => location.replace(`login.html${motivo ? `?motivo=${motivo}` : ""}`);
const DIA = 86400000;
const icono = (nombre) => {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  const u = document.createElementNS(ns, "use");
  u.setAttribute("href", `#i-${nombre}`);
  s.append(u);
  return s;
};
const iniciales = (t) => t.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
const inicioDia = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

if (!(await auth.sesionActual())) irAlLogin();
else await iniciar();

async function iniciar() {
  const [d, correos] = await Promise.all([
    auth.datosUsuario(),
    auth.sb.from("correos_enviados").select("para, cc, asunto, fecha").order("fecha", { ascending: false }).limit(1000),
  ]);
  const enviados = (correos.data || []).map((c) => ({ ...c, fecha: Date.parse(c.fecha) }));

  document.body.classList.remove("verificando");
  particulas(id("particulas"), { maximo: 60 });
  focoDeLuz(document.querySelectorAll(".tarjeta"));
  ondas();

  pintarCabecera(d);
  pintarKpis(d, enviados);
  const grafica = crearGrafica(id("grafica"), enviados);
  document.querySelectorAll(".segmentos button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".segmentos button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      grafica(Number(b.dataset.dias));
    })
  );
  grafica(14);
  const contactos = pintarContactos(enviados);
  pintarActividad(d, enviados);
  conectarPaleta(contactos);
  conectarMenuMovil();

  vigilarSesion(auth, (s, resta) => {
    const total = s.recordar ? auth.RECORDAR_MS : auth.INACTIVIDAD_MS;
    id("kpi-sesion").textContent = formatearTiempo(resta);
    id("kpi-sesion-tipo").textContent = s.recordar ? "Recordada" : "Temporal";
    id("kpi-sesion-tipo").className = `insignia ${s.recordar ? "insignia-ok" : "insignia-no"}`;
    id("kpi-sesion-nombre").textContent = s.recordar ? "Hasta que caduque la sesión" : "Sin actividad, se cierra en";
    id("sesion-barra").style.width = `${Math.max(0, Math.min(100, (resta / total) * 100))}%`;
  }, irAlLogin);

  id("salir").addEventListener("click", async () => {
    await auth.cerrarSesion();
    irAlLogin("salida");
  });
}

// ---------- Cabecera y barra lateral ----------
function pintarCabecera(d) {
  const h = new Date().getHours();
  const saludo = h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
  id("saludo").textContent = `${saludo}, ${d.nombre.split(" ")[0]} 👋`;
  id("subtitulo").textContent = d.accesoAnterior
    ? `Tu último acceso fue el ${formatearFecha(d.accesoAnterior)}. Aquí tienes tu resumen.`
    : "Es tu primer acceso. ¡Bienvenido a SISTEMON!";
  id("avatar").textContent = iniciales(d.nombre);
  id("lateral-nombre").textContent = d.nombre;
  id("lateral-email").textContent = d.email;
  id("nav-seguridad").classList.toggle("mal", !d.tiene2fa);
  id("nav-seguridad").title = d.tiene2fa ? "Protegida" : "Activa la verificación en dos pasos";

  const reloj = () => {
    const ahora = new Date();
    id("hora").textContent = ahora.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const f = ahora.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
    id("fecha").textContent = f[0].toUpperCase() + f.slice(1);
  };
  reloj();
  setInterval(reloj, 1000);
}

// ---------- Métricas ----------
function puntaje(d) {
  const dias = (Date.now() - d.passwordCambiada) / DIA;
  return 40 + (d.tiene2fa ? 35 : 0) + (d.correoConfirmado ? 15 : 0) + (dias < 180 ? 10 : 0);
}

function pintarKpis(d, enviados) {
  const hoy = inicioDia(Date.now());
  const semana = enviados.filter((c) => c.fecha >= hoy - 6 * DIA).length;
  const anterior = enviados.filter((c) => c.fecha >= hoy - 13 * DIA && c.fecha < hoy - 6 * DIA).length;
  contar(id("kpi-correos"), enviados.length, 1100);
  id("nav-correos").textContent = enviados.length || "";
  const tend = id("kpi-correos-tend");
  if (!anterior && !semana) { tend.textContent = "Sin envíos aún"; tend.className = "tendencia igual"; }
  else if (!anterior) { tend.textContent = `+${semana} esta semana`; tend.className = "tendencia sube"; }
  else {
    const cambio = Math.round(((semana - anterior) / anterior) * 100);
    tend.textContent = `${cambio >= 0 ? "▲" : "▼"} ${Math.abs(cambio)}% vs semana pasada`;
    tend.className = `tendencia ${cambio > 0 ? "sube" : cambio < 0 ? "baja" : "igual"}`;
  }
  // Mini gráfica de los últimos 14 días
  const serie = Array.from({ length: 14 }, (_, i) => enviados.filter((c) => inicioDia(c.fecha) === hoy - (13 - i) * DIA).length);
  const max = Math.max(1, ...serie);
  const puntos = serie.map((v, i) => `${(i / 13) * 100},${26 - (v / max) * 22}`);
  id("kpi-correos-linea").innerHTML = `
    <defs><linearGradient id="mini-deg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#6c8cff" stop-opacity=".45"/><stop offset="1" stop-color="#6c8cff" stop-opacity="0"/></linearGradient></defs>
    <polygon points="0,28 ${puntos.join(" ")} 100,28" fill="url(#mini-deg)"/>
    <polyline points="${puntos.join(" ")}" fill="none" stroke="#8aa2ff" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`;

  const destinatarios = new Set(enviados.flatMap((c) => [...c.para, ...c.cc]));
  contar(id("kpi-contactos"), destinatarios.size, 1100);
  id("kpi-contactos-nota").textContent = enviados[0] ? `Último envío: ${formatearFecha(enviados[0].fecha)}` : "Envía tu primer correo";

  const p = puntaje(d);
  contar(id("kpi-seguridad"), p, 1100);
  setTimeout(() => { id("kpi-seguridad-barra").style.width = `${p}%`; }, 100);
  const ins = id("kpi-seg-insignia");
  ins.textContent = p >= 85 ? "Excelente" : p >= 60 ? "Mejorable" : "Baja";
  ins.className = `insignia ${p >= 85 ? "insignia-ok" : "insignia-no"}`;

  if (!d.tiene2fa) {
    id("accion-2fa").classList.add("alerta");
    id("accion-2fa-texto").textContent = "Activa la verificación en dos pasos";
  } else {
    id("accion-2fa-texto").textContent = "Tu cuenta está protegida ✓";
  }
}

// ---------- Gráfica de barras ----------
function crearGrafica(contenedor, enviados) {
  const tip = document.createElement("div");
  tip.className = "grafica-tip";
  tip.style.opacity = "0";
  contenedor.addEventListener("pointerleave", () => {
    tip.style.opacity = "0";
    contenedor.querySelectorAll(".barra").forEach((b) => b.classList.remove("activa"));
  });
  return (dias) => {
    const hoy = inicioDia(Date.now());
    const datos = Array.from({ length: dias }, (_, i) => {
      const dia = hoy - (dias - 1 - i) * DIA;
      return { dia, n: enviados.filter((c) => inicioDia(c.fecha) === dia).length };
    });
    const total = datos.reduce((s, x) => s + x.n, 0);
    id("grafica-resumen").textContent = `${total} correo${total === 1 ? "" : "s"} en los últimos ${dias} días`;
    const paso = Math.ceil(Math.max(4, ...datos.map((x) => x.n)) / 4);
    const tope = paso * 4;
    const W = 700, H = 240, izq = 30, abajo = 24, arriba = 10;
    const ancho = (W - izq) / dias;
    const alto = H - abajo - arriba;
    let svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Correos enviados por día">
      <defs>
        <linearGradient id="degradado-barra" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8aa2ff"/><stop offset="1" stop-color="#9b6cff" stop-opacity=".55"/></linearGradient>
        <linearGradient id="degradado-barra-hover" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#c3cfff"/><stop offset="1" stop-color="#b48cff"/></linearGradient>
      </defs>`;
    for (let i = 0; i <= 4; i++) {
      const y = arriba + alto - (i / 4) * alto;
      svg += `<line class="eje" x1="${izq}" x2="${W}" y1="${y}" y2="${y}"/><text class="eje-texto" x="0" y="${y + 4}">${paso * i}</text>`;
    }
    const cadaEtiqueta = dias <= 7 ? 1 : dias <= 14 ? 2 : 5;
    datos.forEach((x, i) => {
      const h = x.n ? Math.max(3, (x.n / tope) * alto) : 0;
      const bw = ancho * 0.64;
      svg += `<rect class="barra" data-i="${i}" x="${izq + i * ancho + ancho * 0.18}" y="${arriba + alto - h}" width="${bw}" height="${h}" rx="${Math.min(6, bw / 3)}" style="animation-delay:${i * (400 / dias)}ms"/>`;
      svg += `<rect class="zona" data-i="${i}" x="${izq + i * ancho}" y="${arriba}" width="${ancho}" height="${alto}"/>`;
      if ((dias - 1 - i) % cadaEtiqueta === 0) {
        const f = new Date(x.dia);
        const etiqueta = i === dias - 1 ? "Hoy" : dias <= 7 ? f.toLocaleDateString("es", { weekday: "short" }) : `${f.getDate()}/${f.getMonth() + 1}`;
        svg += `<text class="eje-texto" x="${izq + i * ancho + ancho / 2}" y="${H - 4}" text-anchor="middle">${etiqueta}</text>`;
      }
    });
    contenedor.innerHTML = svg + "</svg>";
    contenedor.append(tip);
    contenedor.querySelectorAll(".zona").forEach((z) => {
      z.addEventListener("pointerenter", () => {
        const i = Number(z.dataset.i);
        const x = datos[i];
        contenedor.querySelectorAll(".barra").forEach((b) => b.classList.toggle("activa", b.dataset.i === z.dataset.i));
        const f = new Date(x.dia).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
        tip.innerHTML = `<strong>${x.n} correo${x.n === 1 ? "" : "s"}</strong>${f}`;
        const caja = contenedor.getBoundingClientRect();
        tip.style.left = `${((izq + i * ancho + ancho / 2) / W) * caja.width}px`;
        tip.style.top = `${((arriba + alto - (x.n / tope) * alto) / H) * caja.height}px`;
        tip.style.opacity = "1";
      });
    });
  };
}

// ---------- Contactos frecuentes ----------
function pintarContactos(enviados) {
  const cuenta = {};
  const ultimo = {};
  for (const c of enviados) for (const dir of [...c.para, ...c.cc]) {
    cuenta[dir] = (cuenta[dir] || 0) + 1;
    ultimo[dir] = Math.max(ultimo[dir] || 0, c.fecha);
  }
  const lista = Object.entries(cuenta).sort((a, b) => b[1] - a[1]);
  const max = lista[0]?.[1] || 1;
  id("contactos-vacio").hidden = lista.length > 0;
  id("contactos").replaceChildren(...lista.slice(0, 6).map(([dir, n]) => {
    const li = document.createElement("li");
    const av = document.createElement("span");
    av.className = "avatar";
    av.textContent = iniciales(dir.split("@")[0]);
    const datos = document.createElement("div");
    datos.className = "datos";
    const s = document.createElement("strong");
    s.textContent = dir;
    const sm = document.createElement("small");
    sm.textContent = `${n} correo${n === 1 ? "" : "s"} · último ${formatearFecha(ultimo[dir])}`;
    datos.append(s, sm);
    const uso = document.createElement("span");
    uso.className = "uso";
    const barra = document.createElement("span");
    barra.style.width = `${(n / max) * 100}%`;
    uso.append(barra);
    const ir = document.createElement("a");
    ir.className = "boton-icono";
    ir.href = `correos.html?para=${encodeURIComponent(dir)}`;
    ir.title = `Escribir a ${dir}`;
    ir.setAttribute("aria-label", `Escribir a ${dir}`);
    ir.append(icono("correo"));
    li.append(av, datos, uso, ir);
    return li;
  }));
  return lista.map(([dir]) => dir);
}

// ---------- Actividad (cuenta + correos) ----------
function pintarActividad(d, enviados) {
  const eventos = [
    ...d.historial.map((h) => ({ fecha: h.fecha, texto: h.tipo, detalle: h.dispositivo, clase: h.ok ? "" : "mal" })),
    ...enviados.slice(0, 20).map((c) => ({ fecha: c.fecha, texto: `Correo: ${c.asunto}`, detalle: `Para ${c.para.join(", ")}`, clase: "correo" })),
  ].sort((a, b) => b.fecha - a.fecha).slice(0, 7);
  id("actividad").replaceChildren(...eventos.map((e, i) => {
    const li = document.createElement("li");
    li.className = e.clase;
    li.style.animationDelay = `${300 + i * 60}ms`;
    const s = document.createElement("strong");
    s.textContent = e.texto;
    const sm = document.createElement("small");
    sm.textContent = `${formatearFecha(e.fecha)}${e.detalle ? ` · ${e.detalle}` : ""}`;
    li.append(s, sm);
    return li;
  }));
}

// ---------- Paleta de comandos (Ctrl + K) ----------
function conectarPaleta(contactos) {
  const dlg = id("paleta");
  const input = id("paleta-texto");
  const lista = id("paleta-lista");
  const COMANDOS = [
    { texto: "Nuevo correo", icono: "mas", atajo: "N", accion: () => location.assign("correos.html") },
    { texto: "Ir a Correos", icono: "correo", accion: () => location.assign("correos.html") },
    { texto: "Mi cuenta", icono: "usuario", accion: () => location.assign("panel.html") },
    { texto: "Seguridad y verificación en dos pasos", icono: "escudo", accion: () => location.assign("panel.html#seguridad") },
    { texto: "Ver actividad", icono: "lista", accion: () => location.assign("panel.html#actividad") },
    { texto: "Cerrar sesión", icono: "salir", accion: () => id("salir").click() },
  ];
  let visibles = [];
  let sel = 0;

  const pintar = () => {
    const q = input.value.trim().toLowerCase();
    visibles = COMANDOS.filter((c) => c.texto.toLowerCase().includes(q));
    for (const dir of contactos) {
      if (q && dir.toLowerCase().includes(q)) visibles.push({ texto: `Escribir a ${dir}`, icono: "correo", accion: () => location.assign(`correos.html?para=${encodeURIComponent(dir)}`) });
    }
    if (!contactos.includes(q) && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q)) {
      visibles.push({ texto: `Escribir a ${q}`, icono: "mas", accion: () => location.assign(`correos.html?para=${encodeURIComponent(q)}`) });
    }
    sel = Math.min(sel, Math.max(0, visibles.length - 1));
    if (!visibles.length) {
      const li = document.createElement("li");
      li.className = "vacio";
      li.textContent = "Sin resultados";
      return lista.replaceChildren(li);
    }
    lista.replaceChildren(...visibles.map((c, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === sel));
      li.append(icono(c.icono), c.texto);
      if (c.atajo) { const k = document.createElement("small"); k.textContent = c.atajo; li.append(k); }
      li.addEventListener("pointermove", () => { if (sel !== i) { sel = i; pintar(); } });
      li.addEventListener("click", () => { dlg.close(); c.accion(); });
      return li;
    }));
  };
  const abrir = () => { input.value = ""; sel = 0; pintar(); dlg.showModal(); input.focus(); };

  input.addEventListener("input", () => { sel = 0; pintar(); });
  input.addEventListener("keydown", (e) => {
    const n = Math.max(1, visibles.length);
    if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % n; pintar(); }
    if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + n) % n; pintar(); }
    if (e.key === "Enter" && visibles[sel]) { e.preventDefault(); dlg.close(); visibles[sel].accion(); }
  });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  id("abrir-paleta").addEventListener("click", abrir);
  id("accion-paleta").addEventListener("click", abrir);
  addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (dlg.open) dlg.close(); else abrir(); }
    else if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey && !e.altKey && !dlg.open && !/input|textarea/i.test(document.activeElement?.tagName)) location.assign("correos.html");
  });
}

// ---------- Menú en móvil ----------
function conectarMenuMovil() {
  const lateral = id("lateral");
  const velo = id("velo");
  const cambiar = (abrir) => { lateral.classList.toggle("abierta", abrir); velo.hidden = !abrir; };
  id("abrir-menu").addEventListener("click", () => cambiar(true));
  velo.addEventListener("click", () => cambiar(false));
}

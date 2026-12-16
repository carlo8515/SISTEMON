// Panel de control: solo se ve con la sesión iniciada. Datos reales desde Supabase.
import * as auth from "./auth.js";
import { formatearTiempo, formatearFecha, vigilarSesion } from "./ui.js";
import { particulas, focoDeLuz, ondas, contar, inclinar, movimientoReducido } from "./efectos.js";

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
else {
  const fin = secuenciaDeArranque();
  await iniciar();
  fin();
}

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
  document.querySelectorAll(".kpi, .hud .tarjeta").forEach((t) => inclinar(t, 5));
  luzDelCursor();

  pintarCabecera(d);
  pintarKpis(d, enviados);
  pintarNucleo(d);
  arrancarConsola(d, enviados);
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
  id("saludo").textContent = `${saludo}, ${d.nombre.split(" ")[0]}`;
  id("saludo").dataset.texto = id("saludo").textContent;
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

// ---------- Secuencia de arranque (una vez por sesión del navegador) ----------
function secuenciaDeArranque() {
  const caja = id("arranque");
  if (movimientoReducido || sessionStorage.getItem("sistemon.arranque")) return () => {};
  sessionStorage.setItem("sistemon.arranque", "1");
  caja.hidden = false;
  const LINEAS = [
    "Iniciando núcleo de SISTEMON",
    "Estableciendo canal cifrado TLS",
    "Verificando identidad del usuario",
    "Conectando con la base de datos en la nube",
    "Sincronizando correos y contactos",
    "Calibrando panel holográfico",
  ];
  let i = 0, listo = false, terminado = false;
  const cerrar = () => {
    if (terminado) return;
    terminado = true;
    id("arranque-progreso").style.width = "100%";
    setTimeout(() => caja.classList.add("fuera"), 250);
    setTimeout(() => { caja.hidden = true; }, 900);
  };
  const tic = setInterval(() => {
    if (i < LINEAS.length) {
      const li = document.createElement("li");
      li.innerHTML = `&gt; ${LINEAS[i]}… <b>OK</b>`;
      id("arranque-lineas").append(li);
      i++;
      id("arranque-progreso").style.width = `${(i / LINEAS.length) * 92}%`;
    } else if (listo) { clearInterval(tic); cerrar(); }
  }, 260);
  addEventListener("keydown", () => { clearInterval(tic); cerrar(); }, { once: true });
  caja.addEventListener("click", () => { clearInterval(tic); cerrar(); });
  return () => { listo = true; };
}

// ---------- Luz que sigue al cursor ----------
function luzDelCursor() {
  const luz = id("holo-cursor");
  if (matchMedia("(pointer: coarse)").matches) { luz.hidden = true; return; }
  addEventListener("pointermove", (e) => { luz.style.left = `${e.clientX}px`; luz.style.top = `${e.clientY}px`; }, { passive: true });
}

// ---------- Núcleo ----------
function pintarNucleo(d) {
  const p = puntaje(d);
  setTimeout(() => { id("nucleo-arco").style.strokeDashoffset = String(653 * (1 - p / 100)); }, 200);
  contar(id("nucleo-valor"), p, 1600);
  id("tel-2fa").textContent = d.tiene2fa ? "ACTIVA" : "INACTIVA";
  id("tel-2fa").style.color = d.tiene2fa ? "#6ee7b7" : "#fcd34d";
}

// ---------- Consola del sistema en vivo ----------
function arrancarConsola(d, enviados) {
  const consola = id("consola");
  const cola = [];
  let ocupada = false;
  const hora = () => new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  function escribir(tag, texto) {
    cola.push([tag, texto]);
    if (!ocupada) siguiente();
  }
  function siguiente() {
    const item = cola.shift();
    if (!item) { ocupada = false; return; }
    ocupada = true;
    const [tag, texto] = item;
    const li = document.createElement("li");
    li.className = "escribiendo";
    const t = document.createElement("time"); t.textContent = hora();
    const g = document.createElement("span"); g.className = `tag t-${tag}`; g.textContent = `[${tag.toUpperCase()}]`;
    const x = document.createElement("span"); x.className = "txt";
    li.append(t, g, x);
    consola.append(li);
    while (consola.children.length > 9) consola.firstElementChild.remove();
    let n = 0;
    const paso = movimientoReducido ? texto.length : 2;
    const tic = setInterval(() => {
      n += paso;
      x.textContent = texto.slice(0, n);
      if (n >= texto.length) { clearInterval(tic); li.classList.remove("escribiendo"); setTimeout(siguiente, 250); }
    }, 18);
  }

  // Diagnóstico inicial con datos reales
  const hoy = inicioDia(Date.now());
  const deHoy = enviados.filter((c) => c.fecha >= hoy).length;
  const cuenta = {};
  for (const c of enviados) for (const dir of c.para) cuenta[dir] = (cuenta[dir] || 0) + 1;
  const top = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0];
  escribir("ok", `Identidad verificada: ${d.email}`);
  escribir("ok", `Sincronizados ${enviados.length} correos desde la nube`);
  escribir("info", `Hoy has enviado ${deHoy} correo${deHoy === 1 ? "" : "s"}`);
  escribir(d.tiene2fa ? "ok" : "aviso", d.tiene2fa ? "Verificación en dos pasos: activa" : "Verificación en dos pasos desactivada: actívala en Seguridad");
  if (top) escribir("ia", `Sugerencia: tu contacto más frecuente es ${top[0]}`);
  else escribir("ia", "Sugerencia: pulsa N o Ctrl+K para escribir tu primer correo");

  // Telemetría: latencia real con la base de datos
  const medir = async () => {
    const t0 = performance.now();
    const { error } = await auth.sb.from("perfiles").select("id").limit(1);
    const ms = Math.round(performance.now() - t0);
    id("tel-latencia").textContent = error ? "sin conexión" : `${ms} ms`;
    id("tel-latencia").style.color = error ? "#fca5a5" : ms < 250 ? "#6ee7b7" : "#fcd34d";
    return error ? null : ms;
  };
  medir().then((ms) => escribir(ms == null ? "aviso" : "info", ms == null ? "No hay conexión con la nube" : `Enlace con la nube estable · ${ms} ms`));
  const MENSAJES = [
    async () => { const ms = await medir(); return ms == null ? ["aviso", "Conexión perdida, reintentando…"] : ["info", `Ping a la base de datos: ${ms} ms`]; },
    async () => ["ok", "Reglas de seguridad RLS: cada usuario solo ve sus datos"],
    async () => { const s = await auth.sesionActual(); return s ? ["info", `Sesión ${s.recordar ? "recordada" : "temporal"} · caduca en ${formatearTiempo(s.limite - Date.now())}`] : ["aviso", "Sesión caducada"]; },
    async () => ["ok", "Copia en la nube al día"],
    async () => ["ia", d.tiene2fa ? "Sistema óptimo. Todo en orden." : "Recomendación: activa la verificación en dos pasos (+35 puntos)"],
  ];
  let k = 0;
  setInterval(async () => {
    if (document.hidden) return;
    const [tag, txt] = await MENSAJES[k++ % MENSAJES.length]();
    escribir(tag, txt);
  }, 6000);
}

// Pantalla principal: solo se ve con la sesión iniciada.
import * as auth from "./auth.js";
import { formatearTiempo, formatearFecha, vigilarSesion } from "./ui.js";
import { particulas, focoDeLuz, ondas } from "./efectos.js";

const id = (x) => document.getElementById(x);
const irAlLogin = (motivo) => location.replace(`login.html${motivo ? `?motivo=${motivo}` : ""}`);

if (!(await auth.sesionActual())) irAlLogin();
else await iniciar();

async function iniciar() {
  document.body.classList.remove("verificando");
  particulas(id("particulas"), { maximo: 80 });
  focoDeLuz(document.querySelectorAll(".tarjeta"));
  ondas();
  document.querySelectorAll(".accesos .tarjeta").forEach((t, i) => { t.style.animationDelay = `${150 + i * 80}ms`; });

  const d = await auth.datosUsuario();
  const h = new Date().getHours();
  const saludo = h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
  id("saludo").textContent = `${saludo}, ${d.nombre.split(" ")[0]}`;
  id("subtitulo").textContent = d.accesoAnterior
    ? `Tu último acceso fue el ${formatearFecha(d.accesoAnterior)}.`
    : "Es tu primer acceso. ¡Bienvenido a SISTEMON!";
  id("avatar").textContent = d.nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
  id("resumen-seguridad").textContent = d.tiene2fa
    ? "Verificación en dos pasos activada. Tu cuenta está bien protegida."
    : "La verificación en dos pasos está desactivada. Actívala para proteger tu cuenta.";
  if (!d.tiene2fa) id("resumen-seguridad").classList.add("texto-alerta");
  const fallos = d.historial.filter((x) => !x.ok).length;
  id("resumen-actividad").textContent = `${d.historial.length} eventos recientes${fallos ? ` · ${fallos} intento(s) fallido(s)` : ""}.`;

  const reloj = () => {
    const ahora = new Date();
    id("hora").textContent = ahora.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
    const fecha = ahora.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    id("fecha").textContent = fecha[0].toUpperCase() + fecha.slice(1);
  };
  reloj();
  setInterval(reloj, 1000);

  vigilarSesion(auth, (s, resta) => {
    const total = s.recordar ? auth.RECORDAR_MS : auth.INACTIVIDAD_MS;
    id("reloj-mini").textContent = `⏱ ${formatearTiempo(resta)}`;
    id("resumen-sesion").textContent = s.recordar
      ? `Sesión recordada. Caduca en ${formatearTiempo(resta)}.`
      : `Se cerrará en ${formatearTiempo(resta)} si no hay actividad.`;
    id("sesion-barra").style.width = `${Math.max(0, Math.min(100, (resta / total) * 100))}%`;
  }, irAlLogin);

  id("salir").addEventListener("click", async () => {
    await auth.cerrarSesion();
    irAlLogin("salida");
  });
}

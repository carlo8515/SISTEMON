// Efectos visuales: partículas, foco de luz, inclinación 3D, ondas, máquina de escribir y contadores.
// Todo respeta "reducir movimiento" del sistema operativo.
export const movimientoReducido = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Constelación de partículas que reacciona al ratón ----------
export function particulas(canvas, { distancia = 140, maximo = 120 } = {}) {
  const ctx = canvas.getContext("2d");
  const raton = { x: -9999, y: -9999 };
  let ancho = 0, alto = 0, puntos = [], animando = false;

  function ajustar() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    ancho = canvas.clientWidth;
    alto = canvas.clientHeight;
    canvas.width = ancho * dpr;
    canvas.height = alto * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(maximo, (ancho * alto) / 11000));
    puntos = Array.from({ length: n }, () => ({
      x: Math.random() * ancho,
      y: Math.random() * alto,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      r: Math.random() * 1.5 + 0.6,
      tono: Math.random() < 0.5 ? "150,170,255" : "190,150,255",
    }));
  }

  function cuadro() {
    ctx.clearRect(0, 0, ancho, alto);
    for (const p of puntos) {
      if (!movimientoReducido) {
        p.x += p.vx;
        p.y += p.vy;
        const dx = p.x - raton.x, dy = p.y - raton.y, d = Math.hypot(dx, dy);
        if (d < 120 && d > 0) {
          p.x += (dx / d) * 1.2; // se apartan suavemente del cursor
          p.y += (dy / d) * 1.2;
        }
      }
      if (p.x < 0 || p.x > ancho) p.vx *= -1;
      if (p.y < 0 || p.y > alto) p.vy *= -1;
    }
    ctx.lineWidth = 0.7;
    for (let i = 0; i < puntos.length; i++) {
      const a = puntos[i];
      for (let j = i + 1; j < puntos.length; j++) {
        const b = puntos[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < distancia) {
          ctx.strokeStyle = `rgba(140,160,255,${(1 - d / distancia) * 0.28})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      const dr = Math.hypot(a.x - raton.x, a.y - raton.y);
      if (dr < distancia * 1.4) {
        ctx.strokeStyle = `rgba(170,140,255,${(1 - dr / (distancia * 1.4)) * 0.5})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(raton.x, raton.y);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${a.tono},0.85)`;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (animando) requestAnimationFrame(cuadro);
  }

  function arrancar() {
    if (animando || movimientoReducido || document.hidden) return;
    animando = true;
    requestAnimationFrame(cuadro);
  }

  ajustar();
  if (movimientoReducido) cuadro();
  else arrancar();

  let espera;
  addEventListener("resize", () => {
    clearTimeout(espera);
    espera = setTimeout(() => { ajustar(); if (movimientoReducido) cuadro(); }, 150);
  });
  addEventListener("pointermove", (e) => { raton.x = e.clientX; raton.y = e.clientY; }, { passive: true });
  document.addEventListener("pointerleave", () => { raton.x = raton.y = -9999; });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) animando = false;
    else arrancar();
  });
}

// ---------- Foco de luz que sigue al cursor dentro de un elemento ----------
export function focoDeLuz(elementos) {
  for (const el of elementos) {
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    }, { passive: true });
  }
}

// ---------- Inclinación 3D sutil ----------
export function inclinar(el, maximo = 4) {
  if (movimientoReducido || matchMedia("(pointer: coarse)").matches) return;
  el.addEventListener("pointermove", (e) => {
    if (el.contains(document.activeElement) && document.activeElement.tagName === "INPUT") {
      el.style.transform = "";
      return; // no se mueve mientras escribes
    }
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(1200px) rotateX(${(-y * maximo).toFixed(2)}deg) rotateY(${(x * maximo).toFixed(2)}deg)`;
  });
  el.addEventListener("pointerleave", () => { el.style.transform = ""; });
  el.addEventListener("focusin", () => { el.style.transform = ""; });
}

// ---------- Onda al pulsar botones ----------
export function ondas(raiz = document) {
  raiz.addEventListener("pointerdown", (e) => {
    const b = e.target.closest(".boton");
    if (!b || b.disabled) return;
    const r = b.getBoundingClientRect();
    const onda = document.createElement("span");
    const lado = Math.max(r.width, r.height) * 2;
    onda.className = "onda";
    onda.style.cssText = `width:${lado}px;height:${lado}px;left:${e.clientX - r.left - lado / 2}px;top:${e.clientY - r.top - lado / 2}px`;
    b.append(onda);
    onda.addEventListener("animationend", () => onda.remove());
  });
}

// ---------- Texto que se escribe y se borra ----------
export function maquinaDeEscribir(el, frases, { escribir = 70, borrar = 35, pausa = 1800 } = {}) {
  if (movimientoReducido) {
    el.textContent = frases[0];
    return;
  }
  let i = 0, n = 0, borrando = false;
  const paso = () => {
    const frase = frases[i];
    n += borrando ? -1 : 1;
    el.textContent = frase.slice(0, n);
    let espera = borrando ? borrar : escribir;
    if (!borrando && n === frase.length) { borrando = true; espera = pausa; }
    else if (borrando && n === 0) { borrando = false; i = (i + 1) % frases.length; espera = 350; }
    setTimeout(paso, espera);
  };
  paso();
}

// ---------- Número que cuenta hasta su valor ----------
export function contar(el, hasta, ms = 1200) {
  if (movimientoReducido) { el.textContent = hasta; return; }
  const desde = Number(el.textContent) || 0;
  const inicio = performance.now();
  const tic = (t) => {
    const p = Math.min(1, (t - inicio) / ms);
    const suave = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(desde + (hasta - desde) * suave);
    if (p < 1) requestAnimationFrame(tic);
  };
  requestAnimationFrame(tic);
}

// Revisión básica antes de publicar: si falla, la web NO se actualiza.
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";

const errores = [];

function archivosHtml(dir) {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if ([".git", "node_modules", "scripts", ".github", ".vscode"].includes(nombre)) return [];
    if (statSync(ruta).isDirectory()) return archivosHtml(ruta);
    return nombre.endsWith(".html") ? [ruta] : [];
  });
}

const paginas = archivosHtml(".");
if (!paginas.includes("index.html")) errores.push("Falta index.html");

for (const pagina of paginas) {
  const html = readFileSync(pagina, "utf8");
  if (!/^<!DOCTYPE html>/i.test(html.trim())) errores.push(`${pagina}: falta <!DOCTYPE html>`);
  if (!/<title>.+<\/title>/i.test(html)) errores.push(`${pagina}: falta <title>`);

  // Archivos locales enlazados (css, js, imágenes) deben existir.
  for (const [, ref] of html.matchAll(/(?:src|href)="([^"#?]+)"/gi)) {
    if (/^(https?:|mailto:|tel:|data:|\/\/)/i.test(ref)) continue;
    const ruta = join(dirname(pagina), ref);
    if (!existsSync(ruta)) errores.push(`${pagina}: no existe "${ref}"`);
  }
}

// Los JS deben tener sintaxis válida.
for (const js of readdirSync("js").filter((f) => f.endsWith(".js"))) {
  try {
    new Function(readFileSync(join("js", js), "utf8"));
  } catch (e) {
    errores.push(`js/${js}: error de sintaxis: ${e.message}`);
  }
}

if (errores.length) {
  console.error("❌ Revisión fallida:\n - " + errores.join("\n - "));
  process.exit(1);
}
console.log(`✅ Revisión correcta (${paginas.length} página/s).`);

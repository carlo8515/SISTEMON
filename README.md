# SISTEMON

El código vive en esta carpeta (ábrela en VS Code) y en GitHub. Cada vez que se sube un cambio a la rama `main`, GitHub lo **revisa** y, si está bien, **actualiza la web automáticamente**. Si la revisión falla, la web se queda como estaba.

## Uso diario en VS Code
- `Ctrl+Shift+P` → **Run Task**:
  - **Ver web en local**: abre http://localhost:3000
  - **Revisar código**: comprueba que no haya errores
  - **Publicar en la web (revisar + subir)**: revisa, guarda y sube a GitHub → la web se actualiza en 1–2 minutos

## Estructura
- `index.html` – página principal
- `css/estilos.css` – estilos
- `js/app.js` – lógica
- `scripts/revisar.mjs` – revisión que se hace antes de publicar
- `.github/workflows/publicar.yml` – publicación automática en GitHub Pages

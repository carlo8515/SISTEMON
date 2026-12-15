# SISTEMON

El código vive en esta carpeta (ábrela en VS Code) y en GitHub. Cada vez que se sube un cambio a la rama `main`, GitHub lo **revisa** y, si está bien, **actualiza la web automáticamente**. Si la revisión falla, la web se queda como estaba.

## Uso diario en VS Code
- `Ctrl+Shift+P` → **Run Task**:
  - **Ver web en local**: abre http://localhost:3000
  - **Revisar código**: comprueba que no haya errores
  - **Publicar en la web (revisar + subir)**: revisa, guarda y sube a GitHub → la web se actualiza en 1–2 minutos

## Login
- `login.html` – entrar, crear cuenta, verificación en dos pasos y restablecer contraseña
- `panel.html` – panel privado (sesión, seguridad, actividad, cambiar contraseña, eliminar cuenta)
- `js/cripto.js` – cifrado de contraseñas (PBKDF2), códigos 2FA (TOTP) y fuerza de contraseña
- `js/auth.js` – cuentas, bloqueo por intentos y sesiones
- Las cuentas, el historial de correos y los borradores se guardan **en la nube (Supabase)**: se puede entrar desde cualquier dispositivo. Cada usuario solo puede ver sus propios datos (reglas RLS en `supabase/esquema.sql`).

## Estructura
- `index.html` – pantalla principal (protegida: sin sesión manda al login)
- `css/auth.css` – estilos de todas las páginas
- `js/app.js` – lógica de la pantalla principal
- `correos.html` + `js/correos.js` – redactar correos (plantillas, borrador, contactos, historial) y enviarlos con Gmail, Outlook o la app de correo
- `js/efectos.js` – animaciones (partículas, luz, ondas)
- `scripts/pruebas.mjs` – pruebas automáticas (vectores oficiales RFC 4226/6238)
- `scripts/servidor.mjs` – servidor local (`npm run dev`)
- `scripts/revisar.mjs` – revisión que se hace antes de publicar
- `.github/workflows/publicar.yml` – publicación automática en GitHub Pages

# SISTEMON

Web estática (HTML/CSS/JS) publicada en GitHub Pages.

## Flujo de cambios
1. Hacer el cambio en el código.
2. Ejecutar `npm run revisar`; si falla, corregir antes de seguir.
3. Cuando el usuario pida publicar ("súbelo", "actualiza la web"): `git add -A`, `git commit`, `git push` a `main`.
4. GitHub Actions (`.github/workflows/publicar.yml`) vuelve a revisar y solo publica si pasa.

Añadir nuevas comprobaciones en `scripts/revisar.mjs` y pruebas en `scripts/pruebas.mjs`.

## Login
Flujo: `index.html` y `panel.html` están protegidas; sin sesión redirigen a `login.html`, y al entrar se va a `index.html`.
Cuentas y datos en Supabase (proyecto `izhbyklrinsipkktrdcv`, config en `js/config.js`, tablas y reglas RLS en `supabase/esquema.sql`). Solo va la clave publishable en el código, nunca la secreta. Los JS son módulos ES,
así que para probar hay que servirlos (`npm run dev`, puerto 3000), no abrir el HTML como archivo.
Los ids que empiezan por número (`2fa-...`) se buscan con `getElementById`, no con `querySelector`.

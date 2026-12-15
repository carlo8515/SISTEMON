# SISTEMON

Web estática (HTML/CSS/JS) publicada en GitHub Pages.

## Flujo de cambios
1. Hacer el cambio en el código.
2. Ejecutar `npm run revisar`; si falla, corregir antes de seguir.
3. Cuando el usuario pida publicar ("súbelo", "actualiza la web"): `git add -A`, `git commit`, `git push` a `main`.
4. GitHub Actions (`.github/workflows/publicar.yml`) vuelve a revisar y solo publica si pasa.

Añadir nuevas comprobaciones en `scripts/revisar.mjs`.

# Dice 3D (Static Web)

Aplicación web estática con Three.js + cannon-es para tirar un dado 3D con distintas cantidades de caras (6, 8, 12, 20) y enfoque en realismo PBR.

## Stack
- Three.js (PBR + ACES tone mapping, sombras suaves, IBL opcional).
- cannon-es (física) con Trimesh para rolleo creíble.
- Vite (build rápido) — listo para GitHub Pages.

## Ejecutar en local
```bash
npm install
npm run dev
```
Abre el navegador en `http://localhost:5173/` (o el puerto que indique Vite).

## Deploy en GitHub Pages
1. Cambia `base` en `vite.config.ts` al nombre de tu repo: `base: "/<tu-repo>/"`.
2. Construye y publica:
```bash
npm run build
npm run deploy
```
Configura GitHub Pages para servir desde la rama `gh-pages`.

## HDRI (opcional, recomendado para más realismo)
Coloca un HDR equirectangular llamado `studio_small_03_2k.hdr` dentro de `public/env/`.
Si no lo pones, el proyecto usa una luz ambiental como fallback y sigue funcionando.

## Notas
- El D10 no está incluido en este MVP por la geometría especial que requiere (pentagonal trapezohedron). Soportados: D6 (caja redondeada), D8 (octaedro), D12 (dodecaedro), D20 (icosaedro).
- Para números/puntos realistas, puedes usar texturas PBR propias o Decals/SDF sobre la malla. Este repo prioriza el realismo de material, sombras y rodadura física.
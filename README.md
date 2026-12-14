# The History of a Revolution

Visita interactiva de la exposición de Víctor Córdoba: https://revolution.victorcordoba.com. Web estática, sin servidor, sin base de datos y sin paquetes de npm.

- `dist/` es la web terminada. Es lo único que se sube.
- `src/` tiene el código: `index.html`, `style.css`, `app.js`, tipografías libres e imágenes de referencia.
- `private/` guarda los datos de partida. No se sube ni está en este repositorio, así que reconstruir solo es posible desde la carpeta original del proyecto.

## Verla en local

```bash
python3 -m http.server 4173 --bind 127.0.0.1 -d dist
```

Abre http://localhost:4173. Para verla en el iPhone con la misma wifi, cambia `127.0.0.1` por `0.0.0.0` y abre en el móvil `http://IP-DEL-MAC:4173`.

## Cambiar una obra

1. Sustituye el máster en su carpeta de «Pósters — Originales y editables».
2. En `private/exhibition.json`, actualiza `master`, `masterSizePixels` y `sha256` de esa obra. Los textos están en `label`. El hash se obtiene con `shasum -a 256 archivo`.
3. Reconstruye. Si un máster no coincide con su hash, su tamaño o su hueco en la pared, la construcción se detiene y dice cuál es.

Los pies y enlaces de las referencias se editan en `src/refs/refs.json`. Los enlaces a Drive y Canva no se publican.

## Reconstruir

Necesita Node 20 o posterior e ImageMagick (`brew install imagemagick`).

```bash
node build.mjs
```

Lee los másteres desde la carpeta que contiene este proyecto. Para usar otra, `EXHIBITION_ROOT="/ruta" node build.mjs`. Los originales nunca se modifican.

## Publicar

1. Crea el subdominio `revolution.victorcordoba.com` en Hostinger con su propia carpeta y activa el SSL.
2. Sube el contenido de `dist/`, incluido `.htaccess`, a esa carpeta. No toques la web principal.
3. Abre la web, una obra con su enlace directo y una descarga.

Cada obra tiene su dirección, por ejemplo `https://revolution.victorcordoba.com/#/love-anyway`.

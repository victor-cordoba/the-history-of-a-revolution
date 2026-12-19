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

## Pared de hormigón

El fondo es una vista ampliada de la sala (1.254 × 1.254 px), reconstruida con IA a partir de cuatro fotos del estudio y del fondo frontal, sin carteles ni textos impresos. Se puede alejar hasta ver la sala entera, pero la cámara nunca sale de la foto, y Fit wall vuelve al encuadre inicial. `src/concrete.mjs` se ejecuta al final de `node build.mjs`: lee `src/concrete/placement.json`, coloca cada obra en la foto con su matriz y añade las dos cartelas (`entrance.svg`, A4 a la izquierda, y `exit.svg`, A5 a la derecha) como zonas táctiles. Como en la pared real, cuelgan a los lados del conjunto, centradas en su línea media (la entrada 140 mm a la izquierda y la salida 190 mm a la derecha). El encuadre inicial enmarca solo los carteles; las cartelas se alcanzan arrastrando hacia los lados, y los botones Entrance y Exit primero enfocan su cartela y luego la abren. Tocar una cartela abre `#/entrance` o `#/exit`, las mismas pantallas del menú. Si cambia el conjunto de obras o sus medidas, la construcción se detiene.

Los SVG son trazados de los PDF definitivos. Si se corrige un texto, actualiza el PDF, el SVG de `src/concrete/` y los párrafos de `private/exhibition.json`, que siguen alimentando las pantallas de texto.

## Publicar

La web está en Hostinger, en la carpeta propia del subdominio, separada de la web principal. El repositorio no publica solo.

1. Sube el contenido de `dist/`, incluido `.htaccess`, a `public_html` de `revolution.victorcordoba.com`.
2. Vacía la caché de la CDN desde el panel de Hostinger.
3. Descarga una obra y comprueba que pesa lo mismo que su máster.

No quites `no-transform` de `.htaccess`. Sin eso, la CDN de Hostinger reduce las imágenes y las descargas dejan de ser los originales.

Cada obra tiene su dirección, por ejemplo `https://revolution.victorcordoba.com/#/love-anyway`.

## Versión en español

- Los textos en español están en `src/i18n/es.json`, ordenados por el id de cada obra (el mismo de `src/refs/refs.json`). Cada obra tiene `context`, `medium`, `paragraphs`, `credit`, `refs` (un pie por referencia, en el mismo orden) y, si hace falta, `notes`.
- La compilación genera `dist/exhibition.es.json` y para si falta una obra o si no coincide el número de párrafos o de referencias con el inglés. Si cambias un texto en inglés, cambia también su versión española.
- Los botones y avisos de la interfaz están en el diccionario `ES` al principio de `src/app.js`.
- El botón de arriba a la izquierda del muro cambia de idioma y lo recuerda en el navegador. `/?lang=es` y `/es/` abren directamente la versión en español.
- Las cartelas de entrada y salida dibujadas en el muro siguen en inglés. Al abrirlas, el texto sale en el idioma elegido.

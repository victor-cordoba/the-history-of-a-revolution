// Builds dist/ from the masters. Needs Node 20+ and ImageMagick (`brew install imagemagick`). No npm packages.
//   node build.mjs
// EXHIBITION_ROOT can point to another copy of the exhibition folder. By default it is the folder above this one.
import { readFile, writeFile, mkdir, readdir, copyFile, rm, stat, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const run = promisify(execFile);
const here = import.meta.dirname;
const ROOT = process.env.EXHIBITION_ROOT || path.dirname(here);
const DIST = path.join(here, 'dist');
const SIZES = [320, 640, 1280, 2560];      // long side in pixels, plus the native size
const ATLAS = 0.8;                         // pixels per millimetre in the light first view
const SKY = 300;                           // extra room pixels above the photo, for tall phones

const ex = JSON.parse(await readFile(path.join(here, 'private/exhibition.json'), 'utf8'));
const refs = JSON.parse(await readFile(path.join(here, 'src/refs/refs.json'), 'utf8'));
const exists = p => stat(p).then(() => true, () => false);
const sha = b => createHash('sha256').update(b).digest('hex');
const slugify = s => s.replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ’'‘]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const round = (n, d = 4) => +n.toFixed(d);

// Google Drive may hand back decomposed file names, so compare every segment in NFC.
async function resolve(root, rel) {
  let p = root;
  for (const part of rel.normalize('NFC').split('/')) {
    const hit = (await readdir(p)).find(f => f.normalize('NFC') === part);
    if (!hit) throw new Error(`Missing: ${rel}`);
    p = path.join(p, hit);
  }
  return p;
}

// Square-to-quad homography: wall millimetres to pixels of the clean studio photo.
function homography([p0, p1, p2, p3], W, H) {
  const [dx1, dy1] = [p1[0] - p2[0], p1[1] - p2[1]], [dx2, dy2] = [p3[0] - p2[0], p3[1] - p2[1]];
  const [sx, sy] = [p0[0] - p1[0] + p2[0] - p3[0], p0[1] - p1[1] + p2[1] - p3[1]];
  const det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  const a = p1[0] - p0[0] + g * p1[0], b = p3[0] - p0[0] + h * p3[0], d = p1[1] - p0[1] + g * p1[1], e = p3[1] - p0[1] + h * p3[1];
  return (x, y) => { const u = x / W, v = y / H, w = g * u + h * v + 1; return [(a * u + b * v + p0[0]) / w, (d * u + e * v + p0[1]) / w]; };
}

const [, , wallW, wallH] = ex.wall.viewBox.split(' ').map(Number);
const project = homography(ex.wall.cornersInRoomPixelsTL_TR_BR_BL, wallW, wallH);
// Perspective is so slight that one affine matrix per sheet is exact to the eye and to the fingertip.
function placement({ x, y, width: w, height: h }) {
  const [tl, tr, br, bl] = [project(x, y), project(x + w, y), project(x + w, y + h), project(x, y + h)];
  const avg = i => (tl[i] + tr[i] + br[i] + bl[i]) / 4;
  const u = [0, 1].map(i => (tr[i] - tl[i] + br[i] - bl[i]) / 2 / w), v = [0, 1].map(i => (bl[i] - tl[i] + br[i] - tr[i]) / 2 / h);
  return [u[0], u[1], v[0], v[1], avg(0) - u[0] * w / 2 - v[0] * h / 2, avg(1) - u[1] * w / 2 - v[1] * h / 2].map(n => round(n, 6));
}

await mkdir(path.join(DIST, 'art'), { recursive: true });
await mkdir(path.join(DIST, 'originals'), { recursive: true });

async function buildWork(w) {
  const master = await resolve(ROOT, w.master), bytes = await readFile(master);
  const hash = sha(bytes);
  if (hash !== w.sha256) throw new Error(`${w.title}: the master changed. New sha256: ${hash}`);
  const [W, H] = (await run('magick', ['identify', '-format', '%w %h', master])).stdout.split(' ').map(Number);
  if (W !== w.masterSizePixels[0] || H !== w.masterSizePixels[1]) throw new Error(`${w.title}: expected ${w.masterSizePixels}, found ${W},${H}`);
  if (Math.abs(W / H / (w.box.width / w.box.height) - 1) > 0.005) throw new Error(`${w.title}: proportions do not match its place on the wall`);
  const slug = slugify(w.title), ext = path.extname(master).slice(1).toLowerCase(), long = Math.max(W, H), v = hash.slice(0, 8);
  const original = `originals/${slug}.${v}.${ext}`;
  if (!await exists(path.join(DIST, original))) await copyFile(master, path.join(DIST, original));
  const sizes = [...SIZES.filter(s => s < long), long];
  for (const s of sizes) {
    const out = path.join(DIST, `art/${slug}.${v}.${s}.webp`);
    if (!await exists(out)) await run('magick', [master, '-background', 'white', '-alpha', 'remove', '-alpha', 'off', '-colorspace', 'sRGB', ...(s < long ? ['-filter', 'Lanczos', '-resize', `${s}x${s}`] : []), '-strip', '-define', 'webp:method=5', '-quality', s === long ? '90' : s > 1000 ? '85' : '82', out]);
  }
  const { heading, context, medium, paragraphs, credit } = w.label;
  return { slug, title: heading, context, medium, paragraphs, credit, order: w.labelPage, box: [w.box.x, w.box.y, w.box.width, w.box.height].map(n => round(n)), m: placement(w.box),
    size: [W, H], sizes, v, file: original, bytes: bytes.length, refs: refs[w.id].images, notes: refs[w.id].notes };
}

const works = [], queue = ex.works.map((w, i) => [i, w]);
await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = queue.shift());) { works[j[0]] = await buildWork(j[1]); console.log('✓', works[j[0]].title); } }));
if (works.length !== 31 || new Set(works.map(w => w.slug)).size !== 31) throw new Error('Expected 31 distinct works');

// Remove files left behind by replaced masters.
const keep = new Set(works.flatMap(w => [path.basename(w.file), ...w.sizes.map(s => `${w.slug}.${w.v}.${s}.webp`)]));
for (const dir of ['art', 'originals']) for (const f of await readdir(path.join(DIST, dir))) if (!keep.has(f)) await rm(path.join(DIST, dir, f));

// First view: the studio and one light sheet with the 31 works in their frontal positions.
const room = path.join(here, 'private/room.png'), [rw, rh] = ex.wall.roomPixels;
const band = ['(', '+clone', '-crop', `${rw}x2+0+0`, '+repage', '-resize', `${rw}x${SKY}!`, ')'];
const tmp = path.join(DIST, 'sky.png');
// The ceiling line continues upwards and dissolves into soft light, so tall phones never see an edge.
await run('magick', [room, ...band, '-delete', '0', '(', '+clone', '-virtual-pixel', 'edge', '-blur', '0x70', ')', '(', '-size', `${rw}x${SKY}`, 'gradient:white-black', '-level', '0%,55%', ')', '-composite', tmp]);
await run('magick', [tmp, room, '-append', '-filter', 'Mitchell', '-resize', '200%', '-attenuate', '0.05', '+noise', 'Gaussian', '-strip', '-define', 'webp:method=6', '-quality', '90', path.join(DIST, 'room.webp')]);
await rm(tmp);
const atlas = ['-size', `${Math.round(wallW * ATLAS)}x${Math.round(wallH * ATLAS)}`, 'xc:#cfc9c2'];
for (const w of works) atlas.push('(', path.join(DIST, `art/${w.slug}.${w.v}.640.webp`), '-resize', `${Math.round(w.box[2] * ATLAS)}x${Math.round(w.box[3] * ATLAS)}!`, ')', '-geometry', `+${Math.round(w.box[0] * ATLAS)}+${Math.round(w.box[1] * ATLAS)}`, '-composite');
await run('magick', [...atlas, '-strip', '-quality', '82', path.join(DIST, 'wall.webp')]);
// Featherweight versions of both, so a slow connection shows the whole wall at once.
await run('magick', [path.join(DIST, 'wall.webp'), '-resize', '30%', '-quality', '60', path.join(DIST, 'wall-s.webp')]);
await run('magick', [path.join(DIST, 'room.webp'), '-resize', '16%', '-quality', '50', path.join(DIST, 'room-s.webp')]);
await run('magick', [path.join(here, 'private/Studio Close.jpg'), '-gravity', 'North', '-crop', '2900x1522+200+260', '+repage', '-resize', '1200x630!', '-strip', '-quality', '84', path.join(DIST, 'share.jpg')]);

// Public index: only what the visit needs.
const pub = { wall: { w: wallW, h: wallH, room: [rw, rh], sky: SKY, atlas: ATLAS }, entrance: ex.entrance.paragraphs, exit: ex.exit.paragraphs, works };
const json = JSON.stringify(pub);
const leak = json.match(/\/Users\/|drive\.google|canva\.com|Máster|Pósters/);
if (leak) throw new Error(`Private detail in the public index: ${leak[0]}`);
await writeFile(path.join(DIST, 'exhibition.json'), json);
await cp(path.join(here, 'src/refs'), path.join(DIST, 'refs'), { recursive: true, filter: f => !f.endsWith('.json') });
await cp(path.join(here, 'src/fonts'), path.join(DIST, 'fonts'), { recursive: true });
for (const f of ['app.js', 'style.css', 'icon.svg', '.htaccess']) await copyFile(path.join(here, 'src', f), path.join(DIST, f));
await run('magick', ['-background', 'none', '-density', '300', path.join(here, 'src/icon.svg'), '-resize', '180x180', path.join(DIST, 'icon.png')]);
const version = sha(Buffer.concat(await Promise.all(['app.js', 'style.css', 'exhibition.json', 'wall.webp', 'room.webp'].map(f => readFile(path.join(DIST, f)))))).slice(0, 8);
await writeFile(path.join(DIST, 'index.html'), (await readFile(path.join(here, 'src/index.html'), 'utf8')).replaceAll('__V__', version));
console.log(`\nReady: ${DIST}`);

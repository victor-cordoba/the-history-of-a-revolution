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

const [, , wallW, wallH] = ex.wall.viewBox.split(' ').map(Number);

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
  return { slug, title: heading, context, medium, paragraphs, credit, order: w.labelPage, box: [w.box.x, w.box.y, w.box.width, w.box.height].map(n => round(n)), 
    size: [W, H], sizes, v, file: original, bytes: bytes.length, refs: refs[w.id].images, notes: refs[w.id].notes };
}

const works = [], queue = ex.works.map((w, i) => [i, w]);
await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = queue.shift());) { works[j[0]] = await buildWork(j[1]); console.log('✓', works[j[0]].title); } }));
if (works.length !== 31 || new Set(works.map(w => w.slug)).size !== 31) throw new Error('Expected 31 distinct works');

// Remove files left behind by replaced masters.
const keep = new Set(works.flatMap(w => [path.basename(w.file), ...w.sizes.map(s => `${w.slug}.${w.v}.${s}.webp`)]));
for (const dir of ['art', 'originals']) for (const f of await readdir(path.join(DIST, dir))) if (!keep.has(f)) await rm(path.join(DIST, dir, f));

// Concrete wall. Artwork atlas stays in its original coordinates.

const atlas = ['-size', `${Math.round(wallW * ATLAS)}x${Math.round(wallH * ATLAS)}`, 'xc:#cfc9c2'];
for (const w of works) atlas.push('(', path.join(DIST, `art/${w.slug}.${w.v}.640.webp`), '-resize', `${Math.round(w.box[2] * ATLAS)}x${Math.round(w.box[3] * ATLAS)}!`, ')', '-geometry', `+${Math.round(w.box[0] * ATLAS)}+${Math.round(w.box[1] * ATLAS)}`, '-composite');
await run('magick', [...atlas, '-strip', '-quality', '82', path.join(DIST, 'wall.webp')]);
// Lightweight artwork atlas for slow connections.
await run('magick', [path.join(DIST, 'wall.webp'), '-resize', '30%', '-quality', '60', path.join(DIST, 'wall-s.webp')]);
// Public index: only what the visit needs.
const pub = { wall: { w: wallW, h: wallH, atlas: ATLAS }, entrance: ex.entrance.paragraphs, exit: ex.exit.paragraphs, works };
const json = JSON.stringify(pub);
const leak = json.match(/\/Users\/|drive\.google|canva\.com|Máster|Pósters/);
if (leak) throw new Error(`Private detail in the public index: ${leak[0]}`);
await writeFile(path.join(DIST, 'exhibition.json'), json);
// Spanish version: same works and images, texts from src/i18n/es.json.
const es = JSON.parse(await readFile(path.join(here, 'src/i18n/es.json'), 'utf8'));
const esWorks = works.map((w, i) => {
  const id = ex.works[i].id, t = es.works[id];
  if (!t) throw new Error(`Spanish text missing for ${id}`);
  if (t.paragraphs.length !== w.paragraphs.length) throw new Error(`${id}: ${w.paragraphs.length} paragraphs in English, ${t.paragraphs.length} in Spanish`);
  if (t.refs.length !== w.refs.length) throw new Error(`${id}: ${w.refs.length} references in English, ${t.refs.length} in Spanish`);
  if ((t.notes || []).length !== (w.notes || []).length) throw new Error(`${id}: notes differ`);
  return { ...w, context: t.context, medium: t.medium, paragraphs: t.paragraphs, credit: t.credit,
    refs: w.refs.map((r, j) => ({ ...r, caption: t.refs[j] })), notes: t.notes || w.notes };
});
if (es.entrance.length !== pub.entrance.length || es.exit.length !== pub.exit.length) throw new Error('Spanish entrance or exit has a different number of paragraphs');
await writeFile(path.join(DIST, 'exhibition.es.json'), JSON.stringify({ ...pub, entrance: es.entrance, exit: es.exit, works: esWorks }));
await cp(path.join(here, 'src/refs'), path.join(DIST, 'refs'), { recursive: true, filter: f => !f.endsWith('.json') });
await cp(path.join(here, 'src/fonts'), path.join(DIST, 'fonts'), { recursive: true });
for (const f of ['app.js', 'style.css', 'icon.svg', '.htaccess']) await copyFile(path.join(here, 'src', f), path.join(DIST, f));
await run('magick', ['-background', 'none', '-density', '300', path.join(here, 'src/icon.svg'), '-resize', '180x180', path.join(DIST, 'icon.png')]);
const { concrete } = await import('./src/concrete.mjs');
await concrete(DIST);
console.log(`\nReady: ${DIST}`);

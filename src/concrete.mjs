import path from 'node:path';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('.', import.meta.url)), root = path.join(src, 'concrete');
export async function concrete(dist) {
  const target = name => path.join(dist, name);
  const layout = JSON.parse(await readFile(path.join(root, 'placement.json'), 'utf8'));
  for (const file of ['exhibition.json', 'exhibition.es.json']) {
    const ex = JSON.parse(await readFile(target(file), 'utf8'));
    if (ex.works.length !== 31 || new Set(ex.works.map(w => w.slug)).size !== 31)
      throw Error('Review the positions for the new set of posters.');
    for (const w of ex.works) {
      const pos = layout.works[w.slug];
      if (!pos || !pos.box.every((x,i) => Math.abs(w.box[i]-x)<0.005))
        throw Error('Review physical dimensions for '+w.slug);
      w.m = pos.m;
    }
    Object.assign(ex.wall,{room:layout.room,sky:0,panels:layout.panels});
    await writeFile(target(file),JSON.stringify(ex));
  }
  const assets = ['room.webp','room-s.webp','share.jpg','entrance.svg','exit.svg'];
  for (const name of assets) await copyFile(path.join(root,name),target(name));
  await copyFile(path.join(src,'app.js'),target('app.js'));
  await cp(path.join(src,'stickers'), target('stickers'), {recursive:true});
  const html = await readFile(path.join(src,'index.html'),'utf8');
  const hash = createHash('sha256').update(html);
  for (const name of [...assets,'app.js','style.css','exhibition.json','exhibition.es.json','wall.webp','wall-s.webp'])
    hash.update(await readFile(target(name)));
  for(const f of (await readdir(path.join(src,'stickers'),{recursive:true,withFileTypes:true})).filter(x=>x.isFile()).map(x=>path.join(x.parentPath,x.name)).sort())
    hash.update(await readFile(f));
  const version = hash.digest('hex').slice(0,12);
  await writeFile(target('index.html'),html.replaceAll('__V__', version));
  // /es/ opens the Spanish version.
  await mkdir(target('es'), {recursive:true});
  await writeFile(target('es/index.html'), '<!doctype html><meta charset="utf-8"><title>La historia de una revolución</title><meta name="robots" content="noindex"><script>try{localStorage.setItem("lang","es")}catch(e){}location.replace("../?lang=es"+location.hash)</script><a href="../?lang=es">La historia de una revolución</a>');
  console.log('Concrete wall',version);
}

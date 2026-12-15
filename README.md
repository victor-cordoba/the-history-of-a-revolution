# The History of a Revolution

An exhibition of 31 posters that you can walk up to from your phone.

**[Visit the exhibition →](https://revolution.victorcordoba.com)**

[![The exhibition wall with its 31 posters](docs/wall.webp)](https://revolution.victorcordoba.com)

## Where it comes from

If we talk about resistance, we have to talk about posters. And if we talk about revolutions, we have to talk about one that began two thousand years ago with a carpenter.

Each poster borrows an image its audience knew by heart, such as *We Can Do It!*, a Paris street print from May 1968 or a one-dollar note. One small change lets another voice speak.

Víctor Córdoba made the exhibition in 2026 for the MA Design Products at the Royal College of Art, London.

## The idea

The exhibition starts from a real space, a concrete wall in the RCA studio. The aim is to keep that feeling online and make it interactive, so the wall itself is the interface.

- **Look around.** Drag and pinch to move along the wall, or step back to see the whole room.
- **Come closer.** Tap a poster to read its story. The entrance and exit texts hang at either side of the wall.
- **Go deeper.** Zoom into the details, see the images behind it or download the original.
- **Step back.** You return to the exact spot you left.

![The wall, a poster, its story and the list of works on a phone](docs/phone.webp)

## How it is made

Plain HTML, CSS and JavaScript. The room is a wide view of the studio around the real concrete wall, rebuilt with AI from photographs of the space, and drawn on a canvas with every poster placed in its perspective. The entrance and exit texts hang on it as vector sheets. There is no framework, no database and nothing to install.

To run it on your computer:

```bash
git clone https://github.com/victor-cordoba/the-history-of-a-revolution.git
cd the-history-of-a-revolution
python3 -m http.server 4173 -d dist
```

Then open http://localhost:4173.

| Folder | What is inside |
| --- | --- |
| `dist/` | The finished website |
| `src/` | The code, fonts and reference images |
| `build.mjs` | Prepares the images and builds `dist/` from the working files, which are kept outside this repository |
| `docs/` | Screenshots and [maintenance notes](docs/mantenimiento.md) in Spanish |

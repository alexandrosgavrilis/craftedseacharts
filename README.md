# Crafted Sea Charts

Nautical charts for Minecraft Java worlds, measured from your own save.

Live at: https://alexandrosgavrilis.github.io/craftedseacharts/

> **NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**

Open a world folder or `.zip` and Crafted Sea Charts measures the real depth of every sea column, then draws a chart with depth tints, contours, soundings, coastline, buildings and bridges.

## Features

- **Marks:** lights, lighthouses, lateral and cardinal buoys, bridges, anchorages and text, placed by hand
- **Lights:** real rhythms such as `Fl(2)`, `Iso`, `Q(6)+LFl` and Morse, with colour sectors given from seaward
- **Night test:** every light flashes with its own rhythm, and you can see which ones show at any spot
- **Course plotter:** an A* search for a route that suits your ship's draft, length, beam and mast height, with sailing orders to copy
- **Automatic symbols:** shipwrecks, ocean ruins, monuments, bubble columns and seabed type
- **Unexplored water:** depths and structures predicted from the seed, clearly marked as predictions
- **PNG export**

## Use it

Serve the folder with any web server, or turn on GitHub Pages:

    python3 -m http.server

Then open http://localhost:8000. Opening `index.html` directly from disk does not work, because browsers block its background workers there.

Work on a copy of your world, not one a server is running.

## Privacy

Everything runs in your browser. Your world is never uploaded, and your marks are saved only in that browser. There is no tracking, and nothing is loaded from other sites.

## Limits

- Overworld only, for worlds saved in Minecraft 1.18 or newer
- Predicted depths are approximate and do not know about reefs, caves or your builds
- For your game world only, never for real navigation

## Rebuild the engine

    pip install ziglang==0.17.1
    python3 engine/build.py

## Licence and credits

MIT, see [LICENSE](LICENSE). Everyone whose work made this possible is in [credits.txt](credits.txt). Questions and bugs: please open an issue.

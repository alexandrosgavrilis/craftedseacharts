# Crafted Sea Charts

Have you ever wantednNautical charts for your Minecraft Java worlds? This tool does so from uploaded already explored chunks, with guesses from the seed for unexplored areas.

Live at: https://alexandrosgavrilis.github.io/craftedseacharts/

> A required disclaimer: **NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**

Open a world folder or `.zip` and Crafted Sea Charts measures the real depth of every sea column, then draws a chart with depth tints, contours, soundings, coastline, buildings and bridges.

### Features

- **Marks:** lights, lighthouses, lateral and cardinal buoys, bridges, anchorages and text, placed by hand
- **Lights:** real rhythms according to IHO S-4 (and its mariner reference guide, INT 1).
- **Night test:** preview your changes and compare them to the lights in your world.
- **Course plotter:** an A* search for a route that suits your ship's draft, length, beam and mast height, with sailing orders to copy
- **Automatic symbols:** shipwrecks, ocean ruins, monuments, bubble columns and seabed type
- **Unexplored water:** depths and structures predicted from the seed, clearly marked as predictions
- **PNG export**
- **Save** to a text file using the copy/paste all marks feature

## Use it

Serve the folder with any web server, or simply use the [github page.](https://alexandrosgavrilis.github.io/craftedseacharts/)

## Privacy

Your world is never uploaded to any server and your marks are saved only browser-side. There is no tracking, and nothing is loaded from other sites.

## Requirements

- Overworld only, for worlds saved in Minecraft 1.18 or newer
- Predicted depths are approximate and do not know about reefs, caves or your builds
- For your game world only, never for real navigation

## Rebuild the engine

    pip install ziglang==0.17.1
    python3 engine/build.py

## Licence and credits

MIT, see [LICENSE](LICENSE). Everyone whose work made this possible is in [credits.txt](credits.txt). Questions and bugs: please open an issue.

# Avium Anthology

The stories of the Avium Cinematic Universe: every episode from the Discord stories forum, by series and in reading order.

https://auroruse.github.io/avium-anthology/

Built with Astro. `DESIGN.md` is the design file: pages are built against it, and it changes first.

    npm install
    npm run dev

Episodes are markdown in `src/content/episodes/`, one file each. A series is a record in `src/content/series/`; its `kind`
(main, side, backstory, one-off) is where it stands in the Compendium. The main line's reading order is
`src/content/orders/main-line.yaml`.

A series can have its own cover on the shelf: put the finished picture in `covers/`, named for the series
(`covers/beyond-the-northern-wall.png`, 2:3), and run `npm run covers`. The series' own picture is a piece of that cover with no
lettering in it: name the piece in `covers/stills.json` as left, top, width and height, in parts of the picture.

The moving grounds in `src/scripts/backdrops/` are from React Bits (reactbits.dev), copyright David Haz, under MIT with
the Commons Clause: they are used here as part of this site and are not to be sold or redistributed on their own.

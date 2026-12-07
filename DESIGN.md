# Avium Anthology: design file

Approved by Kirin on 7 December 2026 (section 7 holds the answers). Every page is built against this file, and when a build and this file disagree the file changes first, on purpose.

Direction given so far (Kirin, 7 December 2026): a modern website; a beautiful landing page; immersive stories; smooth and immersive animations; the landing page recreates the bookshelf of stripe.press; ignore the divider ornaments from the Discord posts.

Later the same day, with the first pages standing: "Make the site as fluid, intuitive, immersive, and visually impressive as possible." What was added on that instruction is marked *(added)* below, so each piece can be taken out by name.

---

## 1. The site

**Job:** the home of the Avium Cinematic Universe's stories. It has to make a newcomer want to start, make reading an episode feel like watching it, and let a regular find the next episode in two clicks.

**Readers:** the ACU's own writers and NationStates readers arriving from a Discord link, on phones as often as laptops.

**What it holds:** 239 episodes in 43 series from seven nations' writers, about 650,000 words, 201 banner stills and about 170 stills inside episodes.

### Menu

Shelf · Compendium · Timeline · Editor

Kirin's four tabs, 7 December 2026. The brand mark links to the Shelf. A series, an episode and a nation each have their own page. Editor is not built: its page has the title and who is signed in, or Sign In, and nothing else yet. Main Line and Nations are no longer tabs; they are views of the Compendium, reached from the row of views under its title (All · Main Line · Nations). Whether they stay is Kirin's to say.

### Signing in

With GitHub, the way the Football Engine does it (Kirin, 7 December 2026), through the same registry server and the same session, so on the same site signing in to one signs in to the other. The bar ends in Sign In with the GitHub mark; signed in, it is the person's GitHub picture, and pressing it shows their name, their standing (Overseer, Writer and their nations, or Reader) and Sign Out. A writer is whoever the accounts list names for a nation. Signing in changes nothing else until the Editor is built.

### Pages

**Shelf (home).** The whole first screen is the bookshelf. Scrolling down leaves it, as on stripe.press. Below it: Latest, then the footer. Nothing else.

**Latest.** The six latest episodes as a gallery, after stripe.press's multimedia row. Their stills stand in a row, large, the one chosen at full strength and the others dimmed. Pressing another still chooses it: the row slides and the lines under it change. Pressing the chosen still opens the episode. Under the row, on one line of three columns: the episode's title, series and number; its opening lines with Set, Posted and Words; and Read. Previous and Next stand beside the heading with the count. Dragging the row, a sideways swipe and the arrow keys also change it.

**Footer.** On every page: the four tabs as one row of large buttons, the current one marked, Editor dimmed. Under them the small line with the Talopedia and the Map.

**Compendium.** Every series as a ledger, the shelf's books first in the shelf's order and then every other series by nation: still, name, nation, set, episodes, words.

**Series.** Reached by opening a book. The book's cover still fills the top of the page and the page continues out of it, with Read under the title (the same Read as the shelf's). Then the episodes as a ledger: number, still, title, set, words. Seasons are tabs.

**Episode.** The reader, section 3.

**Main Line.** The approved reading order as one ledger, side arcs in italics and marked Optional, meetings listed without a link until they are hosted. A still stays pinned beside the list and changes to the entry under the pointer or at the centre of the screen.

**Timeline.** Every dated episode in the order it happens, as one reel of stills scrubbed sideways by the page's scroll (two pixels of reel for each pixel of scroll), each marked with its nation. Above the reel: the year under the centre of the screen, counting like an odometer, and beside it the axis from 1886 to 1935 with a bar for each month's episodes and a line at the present place. Pressing or dragging along the axis goes to that date. A new year is marked in the reel. An episode with no still has a title card in its place. Dragging the reel, a sideways swipe and the arrow keys also move it.

**Nation.** That nation's series and episodes as ledgers.

### Words

Labels are the plain noun or verb: Read, Episodes, Next, Set, Words, Optional, Meeting. No sub-captions, hints or explainer lines. Empty lists say None. The site has one sentence of description, in the page's share card and nowhere on screen.

### Data

Everything is read from files at build time: one markdown file per episode, one record per series, the reading order as one file, nations and flags copied from the Talopedia.

---

## 2. The shelf

A recreation of the stripe.press shelf in our own code, type and covers. Nothing of Stripe's is copied: no fonts, covers, textures or text.

```
┌──────────────────────────────────────────────────────────────────────┐
│ [mark] Avium Anthology             Shelf  Compendium  Timeline  Editor│
│ Main Line                                                             │
│                                                                       │
│  …rthern Wall      NICHIRIN       Blue Moon      George Elw…          │  title row
│                                                                       │
│ ▌▌ ▌▌▌ ▌ ▌▌▌▌ ▌▌ ┌──────────────┐ ▌▌▌ ▌ ▌▌ ▌▌▌▌ ▌ ▌▌▌ ▌▌             │
│ ▌▌ ▌▌▌ ▌ ▌▌▌▌ ▌▌ │  NICHIRIN    │ ▌▌▌ ▌ ▌▌ ▌▌▌▌ ▌ ▌▌▌ ▌▌             │  spines, and the
│ ▌▌ ▌▌▌ ▌ ▌▌▌▌ ▌▌ │  [ still ]   │ ▌▌▌ ▌ ▌▌ ▌▌▌▌ ▌ ▌▌▌ ▌▌             │  book in focus
│ ▌▌ ▌▌▌ ▌ ▌▌▌▌ ▌▌ │              │ ▌▌▌ ▌ ▌▌ ▌▌▌▌ ▌ ▌▌▌ ▌▌             │  facing out
│ ▌▌ ▌▌▌ ▌ ▌▌▌▌ ▌▌ └──────────────┘ ▌▌▌ ▌ ▌▌ ▌▌▌▌ ▌ ▌▌▌ ▌▌             │
│                                                                       │
│ NICHIRIN  Nichirin  1928–1930  42 EPISODES  218,304 WORDS         Read│  foot row
└──────────────────────────────────────────────────────────────────────┘
```

- **One book per series.** The one-offs are bound together as one volume. 43 books.
- **Thickness is the word count.** NICHIRIN and E.S.U are the thick volumes; a single episode is a slim one. Every book is the same height (Kirin, 7 December 2026), as on the stripe.press shelf.
- **Each book stands apart from the next**, as on the stripe.press shelf, with a gap about half a thin spine wide. Through the gaps the books left of the centre show their front covers and the books right of it their plain backs.
- **Which books, and their order** (Kirin, 7 December 2026: "the shelf should only show a feature collection", "organize these properly for best browsing experience"). The shelf holds nineteen chosen series, listed in `src/content/orders/shelf.yaml`; every other series is in the Compendium. It opens on Beyond the Northern Wall, where the main story starts. To its right, the main story as it is read (Station to Station, MAJESTY, In My Beginning Is My End, NICHIRIN, Blue Moon, E.S.U, Clair de Lune, The Engawa, Sundown, GRUPPA KROVI), then the rest of the world (VARAHMEHR, The Southern Question, TURULIA). To its left, because the shelf is a ring, the books set before it, oldest furthest: NCH Fubuki, Mayu Kitta, George Elwood, Archer Maine, Die Toteninsel. No label stands over the shelf.
- **A ring.** The last book stands to the left of the first, so the shelf is full on both sides wherever it is, and it can be turned past either end without stopping. *(added)*
- **Travel.** The shelf moves sideways by dragging it (it can be thrown), a sideways swipe or wheel, the arrow keys, and pressing a spine or a name. It settles with one book centred. A move that starts from rest gathers speed before it slows (Kirin, 7 December 2026: "needs to have a speed curve or something for smoothness"), and takes longer the further it goes; a throw, or a move begun while the shelf is already moving, only slows. Scrolling down does not move it: it scrolls the page, and the shelf is left behind. As it goes, it falls back a little slower than the page and its lamp goes down. The book in focus is remembered for the visit, so coming back from a series returns to it.
- **The book in focus** turns from spine to cover as it reaches the centre, and its neighbours part to give it room. It stops a few degrees short of square, so its depth still shows.
- **Title row.** The focused series' name set large above the shelf, with its neighbours' names dimmed and in italics to either side, sliding with the shelf.
- **Foot row** (Kirin, 7 December 2026). Left: the focused series, its nation with flag, the years it is set in, its episode count and its word count. Right: Read, alone. Nothing in the row is set in lowercase: the two counts are in capitals (18 EPISODES, 106,168 WORDS), the rest in capital case.
- **Read** opens the series page, where its episodes are; the plate on the cover travels into that page's opening still. The series page's own Read is the one that opens an episode.
- **Opening a book** (Episodes, or pressing the book in focus): the plate on its cover is the picture the series page opens on, so it travels there and grows into it, with no cut. Pressing any other book brings it to the centre.
- **A link can name a book:** `/#nichirin` opens the shelf on it.
- **Phones:** the same shelf, fewer books in view, the focused book about two thirds of the width, swiped sideways.
- **Without WebGL, with reduced motion, and for screen readers:** the same series as a ledger. The ledger is always in the page; the shelf is drawn over it.

**The books.** Clothbound, drawn in 3D with real light and soft shadow.
- **Every spine is its own** (Kirin, 7 December 2026: "The books on the shelf are quite indiscernable right now, spine-wise", against the stripe.press shelf). A series record gives its book a cloth colour and a spine setting: one of six faces (Literata, Libre Caslon Condensed, Neue Montreal, IBM Plex Mono, Cardo, League Gothic), an ink, capitals or not, italic or not, tracking, and whether the name stands at the head of the spine or in its middle. Cloths run from near-black to bone and orange, and no book shares cloth, ink and face with the one beside it. A book with its own cover takes its cloth from the cover, and its record names an ink from the cover's own (gold for Beyond the Northern Wall, black for NICHIRIN).
- A series with no setting of its own keeps the plain rule: cloth colour from its key still, muted (one of eight bookcloth colours when the still is black and white or missing), and Literata in cream foil.
- The cloth has a weave that can be seen, as on the stripe.press shelf (Kirin, 7 December 2026: "Add book cover texture to books"): threads over and under, no two spun alike, standing up off the board so the lamp catches them. A series' own cover keeps its colours and takes the same relief.
- A pale ink is foil stamped into the cloth: it catches the lamp as the book turns. A dark or coloured ink is pigment, flat on the cloth.
- Spine: the series name running down it in its own face and ink, as large as the spine allows; the nation below and the Anthology mark at the foot, in the same ink, are the same on every book.
- Cover: the series name, the nation, the years, and the key still set into the cover as a plate.
- The key still is the first episode's banner until a series record names another. A series with no still has its name alone on the cover, set large, with the mark.
- **A series can have its own cover** (Kirin, 7 December 2026: "Implement custom book covers"). A finished picture in `covers/`, named for its series (`covers/beyond-the-northern-wall.png`), takes the place of the drawn cover whole: nothing is added over it, no plate, no lettering, no hinge. The spine keeps its stamped lettering and takes its cloth colour from the picture's own ground beside the spine. `npm run covers` makes them ready (`public/covers/`, `src/data/covers.json`).
- Every book is 2:3, the proportions the cover art is made at (2000 by 3000), so a cover is never cropped or stretched.

**The room.** *(added)* One lamp over the centre of the shelf, so the books at the edges fall away into the dark. The board the books stand on is dark and polished and carries their reflections. Behind the shelf, the room takes the colour of the focused book's still, softly, once the shelf has stopped on it. The reader's pointer shifts the eye a few centimetres, so the shelf has depth to look into.

---

## 3. The reader

An episode opens like a film and reads like a book.

```
┌──────────────────────────────┐      ┌──────────────────────────────┐
│                              │      │ NICHIRIN S3E4   Eretz, 04:22 │  bar: where you are
│        [ the still,          │      │━━━━━━━━━━░░░░░░░░░░░░░░░░░░░░│  progress
│          full screen ]       │      │                              │
│                              │      │     Old Court Building…      │
│  NICHIRIN  S3E4              │  →   │     04:30, 19 July 1930      │  scene header
│  Bodysnatchers               │      │                              │
│  Nichirin · 18 to 19 July    │      │   Narration in the reading   │
│  1930 · 3,300 words          │      │   face, 62 to 68 characters  │
└──────────────────────────────┘      │   a line.                    │
                                      │                              │
                                      │   Mendel Shneerson  Find her.│  speech
                                      └──────────────────────────────┘
```

- **Opening.** The banner still fills the screen at full strength with the series, the episode number and the title over it. As the reader scrolls, the still eases back, dims and softens into the backdrop, and the text rises over it.
- **The page takes its colour from its pictures.** The backdrop glows faintly in the colour of the most recent still and crosses to the next one's colour as it arrives. The colours are measured from the images at build time.
- **Stills inside an episode are cuts.** Each starts at the width of the text and opens to the full screen as it crosses the centre, then closes behind the reader.
- **Scene headers** are set apart as place and time: a header written "Place | time" has the time small above and the place large below it, under a hairline. Each one sets itself letter by letter the first time it comes into view, and the bar at the top always shows the scene being read.
- **Speech.** The speaker's name in the interface face, the line in the reading face, no quotation marks. When one speaker has several lines in a row, the name shows once.
- **Telegrams and letters** are set as documents on their own panel.
- **Scene breaks** are space and one short line. The divider images from the Discord posts are dropped.
- **Next.** The episode ends on the next episode's still. Scrolling on opens it into the next page with no cut. When the episode is on the main line, Next follows the main line.
- **Controls:** text size, previous and next (also the left and right arrow keys). The reader remembers how far each episode was read, in the browser only.
- The body text itself never animates.

---

## 4. Look

Modern, dark and quiet, so that the books and the stills are the only colour on the page.

### Colour

| Token | Hex | Use |
|---|---|---|
| `--black` | #000000 | the ground on every page |
| `--panel` | #101114 | the ledger's hover row, document panels |
| `--line` | #26282D | hairlines |
| `--text` | #F3F5F9 | text |
| `--text-2` | #A4ABB8 | secondary text |
| `--text-3` | #6F7786 | labels, counts |
| `--ignis` | #7FA8FF | the corner of the family icon: focus ring, progress line, links in running text |
| `--tint` | from the still | the reader's backdrop glow and the book cloth; never used for text |

### Type

Two families.
- **Literata** for everything read: episode text, and the series and episode titles at its display size. Chosen because much of the narration is in italics, and its italic stays easy to read at length.
- **Libre Caslon Condensed** for the shelf's title row only: a narrow display serif with strong contrast, so the name in focus reads at a smaller size and more of the names beside it fit in the row. Roman for the name in focus, italic for the others.
- **PP Neue Montreal** for the interface: the bar, labels, ledgers, speaker names, figures. The house face of RBRWT and the engine; the files are in the engine's `src/fonts/`.
- Telegrams and letters: **IBM Plex Mono**, loaded by name. Never JetBrains Mono.

| Role | Face | Desktop / phone |
|---|---|---|
| Shelf title | Libre Caslon Condensed, regular | 74 / 36px |
| Episode title | Literata, display size | 72 / 40px |
| Reading text | Literata | 20 / 18px, line height 1.7 |
| Speaker | Neue Montreal Medium | 15px |
| Label | Neue Montreal Medium | 13px, sentence case |
| Figures | Neue Montreal, tabular | 13 to 15px |

### Space, shape, images

- Content width 1240px; reading column 62 to 68 characters; equal left and right edges on every page.
- Square corners everywhere. No pills, no shadows on interface parts; the only shadows are the ones the books cast.
- Sets of things are ledgers with aligned columns, the same column widths on every page that lists episodes. The shelf is the one place a set is shown as objects, because there the objects are the point.
- Stills are shown at their own proportions, never cropped to a common box, except the 16:9 thumbnail in a ledger row.
- Names never wrap or shrink; one too long for its place slides under an edge fade.

### Motion

- **Page change:** the picture the reader clicked travels into its place on the next page (a ledger still into the episode's opening, a book cover into the series page), and the rest crosses through black in 300ms.
- **Scrolling** is smoothed on every page.
- **On load,** each page has one entrance: the shelf's lamp comes up as its books settle onto the board, left to right; the episode title sets line by line.
- **Speed.** Nothing on the shelf jumps to a new state. A book coming forward, the cover's turn toward the pointer and the eye's shift each gather speed from rest and ease to a stop, on the clock and not by the frame, so they move alike on every screen.
- **Hover:** a ledger row lights and its still grows slightly; on the shelf, the book under the pointer comes forward off the row, tips out and brightens, and the books beside it follow by less, so a wave runs along the spines as the pointer moves. The cover in focus turns to face the pointer. A name in the title row and its book answer each other: hovering either one brings out both.
- **Reduced motion:** all of it stops; pages appear in their final state, the shelf is the ledger, the timeline's reel scrolls sideways by itself, and an episode's still stays with its opening.
- No sound. No custom pointer. No parallax on text.

### Moving grounds

Four pages have a moving ground behind them, chosen from React Bits' 68 backgrounds (Kirin, 7 December 2026: "Port all picks") and run without React. Each is plain to see at a glance and stays under the text (Kirin, 7 December 2026: Light Rays and Threads were "not obvious enough"), takes the pointer nowhere, stops when out of sight and is left out under reduced motion.

| Page | Ground | As set here |
|---|---|---|
| Shelf | Light Rays | warm white, from the top centre: the lamp's light in the air, behind the books, shafts plainly visible, fading as the shelf is left |
| Compendium, and its views | Topography | grey contour lines behind the whole page, held in place while the list scrolls over them, so they never scroll away; rises under the pointer |
| Timeline | Threads | white, nearly level, behind the reel, bright enough to read as threads |
| Editor | Pattern Waves | grey halftone, like print |

Series and episode pages have none: the still is the ground. The sources are in `src/scripts/backdrops/`, each with its notice (MIT + Commons Clause, David Haz).

---

## 5. Not this

No light cream or beige. No card grids. No rounded corners or pills. No gradient washes. No uppercase tracked label above every heading. No middle-dot strings as decoration (the foot row's facts are the one list of that kind). No arrow glued to link text. No fade-in on every section. No explainer copy. No ornaments from the Discord posts. Nothing of Stripe's own design beyond the idea of the shelf.

## 6. Build

Astro, static, GitHub Pages, as the Talopedia.

- **three.js** for the shelf only, loaded on the home page alone.
- **GSAP** (ScrollTrigger, SplitText, Flip; all free) for scroll-linked motion and text, and **Lenis** for smooth scrolling.
- **Astro's view transitions** for page changes.
- **React Bits** as the reference for effects, ported by hand without React as on RBRWT: ScrollExpand (the cuts and Next), DecryptedText (scene headers), SplitText (titles), GradualBlur (the bar's edge). Licence: MIT with the Commons Clause, which allows use in a site.
- Images are prepared at import: each still in three widths, its colour measured, its size recorded so nothing shifts while loading.

Data work with no visual side, to do first: drop the 490 divider strips (13 of them were taken as banners); series records; the main-line file; one "set" date per episode that ignores flashbacks; nations and flags from the Talopedia.

Skills installed in `.claude/skills/` for this build: Anthropic's `frontend-design` and GreenSock's seven official GSAP skills.

## 7. Decisions

Answered by Kirin, 7 December 2026.

1. **Cover design.** Cloth, title and the key still as a plate.
2. **Renderer.** three.js.
3. **Theme.** Dark only.
4. **Looking at my own work.** Yes: each page is checked in a browser before it is shown.

Still open:

- **The first book.** The shelf opens on Akane Shikinami-Hoffmann, because it is first on the main line. It has no still, so the first cover a visitor sees is type alone.
- **Meetings and war rooms** on the main line have no page yet.

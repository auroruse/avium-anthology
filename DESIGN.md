# Avium Anthology: design file

Approved by Kirin on 7 December 2026 (section 8 holds the answers). Every page is built against this file, and when a build and this file disagree the file changes first, on purpose.

Direction given so far (Kirin, 7 December 2026): a modern website; a beautiful landing page; immersive stories; smooth and immersive animations; the landing page recreates the bookshelf of stripe.press; ignore the divider ornaments from the Discord posts.

Later the same day, with the first pages standing: "Make the site as fluid, intuitive, immersive, and visually impressive as possible." What was added on that instruction is marked *(added)* below, so each piece can be taken out by name.

---

## 1. The site

**Job:** the home of the Avium Cinematic Universe's stories. It has to make a newcomer want to start, make reading an episode feel like watching it, and let a regular find the next episode in two clicks.

**Readers:** the ACU's own writers and NationStates readers arriving from a Discord link, on phones as often as laptops.

**What it holds:** 239 episodes in 43 series from seven nations' writers, about 650,000 words, 201 banner stills and about 170 stills inside episodes.

### Menu

Shelf · Compendium · Timeline · Editor

Kirin's four tabs, 7 December 2026. The brand mark links to the Shelf. A series and an episode each have their own page. The Editor is section 5: on the published site its page has the title and who is signed in, or Sign In, and nothing else until its server is deployed. Main Line and Nations were pages and are gone (Kirin, 7 December 2026): the main line is a section of the Compendium and its reading order is the Compendium's second arrangement; a nation is named beside a story and has no page.

### Signing in

With GitHub, the way the Football Engine does it (Kirin, 7 December 2026), through the same registry server and the same session, so on the same site signing in to one signs in to the other. The bar ends in Sign In with the GitHub mark; signed in, it is the person's GitHub picture, and pressing it shows their name, their standing (Overseer, Writer and their nations, or Reader) and Sign Out. A writer is whoever the accounts list names for a nation. What a writer may do is the Editor's rules (section 5).

### Pages

**Shelf (home).** The whole first screen is the bookshelf. Scrolling down leaves it, as on stripe.press. Below it: Latest, then the footer. Nothing else.

**Latest.** The six latest episodes as a gallery, after stripe.press's multimedia row. Their stills stand in a row under a small heading (the section was made smaller, Kirin, 7 December 2026: the heading is one line of the display face at reading size, and a still is two fifths of the page wide), the one chosen at full strength and the others dimmed. Pressing another still chooses it: the row slides and the lines under it change. Pressing the chosen still opens the episode. Under the row, on one line of three columns: the episode's title, series and number; its opening lines with Set, Posted and Words; and Read. Previous and Next stand beside the heading with the count. Dragging the row, a sideways swipe and the arrow keys also change it.

**Footer.** On every page: the four tabs as one row of large buttons, the current one marked, Editor dimmed. Under them the small line with the Talopedia and the Map.

**Rolls, forces and attendees** (Kirin, 7 December 2026: "the meetings attendees as well as wars will want its own UI for rolls and whatnot, properly"). Three pieces of an episode are set as their own thing, each between two hairlines, in the interface face with the numbers in one column:
- *A dice roll.* What is rolled for (the reading face) and who rolls, on one line. Under it, left: the modifiers, signed number then reason, and the net under a rule; any table of outcomes ("10+ = Yes"). Right: one row for each thing rolled for, its die in an outlined square and what it comes to in a filled one; a natural 20 has the brighter outline; "Overclock" or "Overkill" is named under them. The importer gathers a roll from the posts it is spread over (the setup, the dice bot's throw, the result) into one `roll` block (`scripts/rp-blocks.mjs`).
  A roll is credited to the nation of the account that made it (`import/accounts.json`), never to the nickname the bot printed that day (Kirin, 7 December 2026: "Elysian State of Poo lol. Make sure all rolls correspond to an actual user").
- *A list of forces.* Its name, then each thing and how many, in two columns; a list with names under its lines (the ships of a class) runs in one. A `forces` block, made by the importer from a post that is a heading and lines of things with numbers.
- *Who is at a meeting.* (Kirin, 7 December 2026: "It should show their occupation if available, and then name, and then the nation with a tag.") Every list is set the same way whatever the writer typed: "Venue" and the place, then "Attendees" and one row a person, in three columns: occupation, name (in the reading face), nation as a square outlined tag at the right edge. A person of two nations carries two tags; a delegation with nobody named is a tag alone; a list where no occupation is given drops that column; "Observers" and the like stay as a sub-label over their rows. On a phone the occupation sits above the name. The people are checked by hand in `src/data/attendees.json` (by episode file name; a row is `[occupation, name, nation]`), and `src/lib/blocks.mjs` puts them where the typed list stood. A meeting not in that file is set from its typed lines in the same form.
A heading typed in capitals inside these is set in ordinary capitals and small letters. The bold line an episode opens on, when it has no sentence in it, is its first scene header.

**Compendium.** Runs the width of the screen, as the shelf does. Two arrangements, turned between by one switch at the head, Reading order.

- *By standing* (the page as it opens). Six sections: Main Line, Side Arcs, Backstories, Standalones, Meetings, War Room (labels are in capitals throughout). Meetings and War Room are the roleplay threads of those two forums, listed by episode as the standalones are (Kirin, 7 December 2026); every meeting with a writer who has an account is in, and of the war rooms only those with narrative or a direct tie to the story (the six operations and the Kadmona Bank Shooting). Which arc is which is each series' `kind` in its record; the first sorting is mine and Kirin is to send the lists. Each of the first three opens with its arcs as books, face out, in a row that runs to the right edge of the screen (only the arcs with a cover of their own; a section with none has no row; the covers stand in the order of the table under them and move when it is sorted), and then a table: number, still, arc, nation, set, episodes, words. Standalones are listed by episode, since the volumes they were filed in are only folders. Meetings that are one run (SEELE, Kakugi, The Hyperborea Talks, Mizuhara Pentapartite and the rest: `src/data/meeting-groups.json`, names in title case) stand as one row with their count, years and words; pressing it shows the meetings in it a step in under it, and a sort moves the run with its meetings (Kirin, 7 December 2026). The Meetings page lists them the same way. Every column sorts when its heading is pressed, and turns round when pressed again; rows slide to their new places. The Main Line opens sorted by importance (the shelf's order, then the longer before the shorter); Side Arcs, Backstories and Standalones open by when they are set, earliest first, and the number in the first column is still the importance.
- *Reading order.* The order for someone new (`orders/main-line.yaml`; Kirin, 7 December 2026: "a list of standalone episodes"), one row for each episode, in five parts (named by Kirin, 7 December 2026): Prologue, Part One: Hyperborea, Part Two: MAJESTY, Part Three: Monsoon, Part Four: Point of No Return. The side list names them short (Prologue as 00, then 01 to 04) and under them has three filters, Required, Recommended and Optional, each a square that fills, with its count; at least one stays on, the choice is kept in the browser (`aa:tiers-off`), and on a narrow screen the filters stay as a row when the side list goes. The series named Archer Maine has its own cover on the shelf (`covers/archer-maine.png`). Backstories come first, then the main story in the order it happens; a run of a series is split only where an episode leans on another series. Each row has a box to tick, its number, still, title, arc (a standalone names its nation), tier, when it is set and its length. The tiers are Required (the main story cannot be followed without it), Recommended (it gives the main story weight) and optional (it touches it lightly), which is shown as no word at all (Kirin, 7 December 2026: the Optional and Outdated tags were removed); a run takes the highest tier among its episodes. A meeting or war room not hosted here would keep its place as a plain row that says so; the seven the order names are all hosted now. Series with no link to the main line are not in the order (Turulia, Turulia Standalones, False Stars, What the Snow Preserves, Exodus). The placing rests on a full read of all 237 episodes by 21 readers, whose reports are in `import/order/out/`. What has been ticked is kept in the browser (`aa:done`) and counted at the head of the side list. Which arrangement was last open is kept too. Meetings and war rooms are in the same list (Kirin, 7 December 2026: "Incorporate meetings into the reading order"): all 89 meetings and 7 war rooms, each placed where a Sonnet reader who read it in full put it (after what it needs, before what it sets up) and tiered the same three ways; reports in `import/order/out/m01.json` to `m08.json`, brief in `import/order/MEETINGS-BRIEF.md`.
- *The turn.* Pressing the switch, what is on the screen leaves a row at a time and the other arrangement arrives a row at a time (after React Bits' Animated List).
- *The side list* (after React Bits' Line Sidebar, written here by hand): a line and a name for each section, standing beside the page as it scrolls. The lines near the pointer lengthen and their names step out, by how near they are; the section on the screen is marked. In reading order there is a line for each of the five parts. Below 980 px the side list goes.

**Series.** Reached by opening a book. The book's cover still fills the top of the page and the page continues out of it, with Read under the title (the same Read as the shelf's). Then the episodes as a ledger: number, still, title, set, words. Seasons are tabs.

**Episode.** The reader, section 3.

**Timeline.** Runs the width of the screen, as the shelf does. A frame nearing either edge of the screen is pressed thin toward the middle, blurred a little and dimmed, as if the row ran through glass there (after React Bits' Flex Carousel, without its endless loop: the reel has two ends). Every dated episode in the order it happens, as one reel of stills scrubbed sideways by the page's scroll (two pixels of reel for each pixel of scroll), each marked with its nation. Above the reel: the year under the centre of the screen, counting like an odometer, and beside it the axis from 1886 to 1935 with a bar for each month's episodes and a line at the present place. Pressing or dragging along the axis goes to that date. A new year is marked in the reel. An episode with no still has a title card in its place. Dragging the reel, a sideways swipe and the arrow keys also move it.

### Words

Labels are the plain noun or verb: Read, Episodes, Next, Set, Words, Meeting. No sub-captions, hints or explainer lines. Empty lists say None. The site has one sentence of description, in the page's share card and nowhere on screen. The footer (Kirin, 7 December 2026) carries one notice under the four tabs, that LLM-generated prose is prohibited under the NationStates Artificial Intelligence Act and RA#6, The Human Standard Act, and that AI-generated visualizers appear as supplementary images, and beside it The Talopedia, Avium Maps and the Avium Football Engine, each as its own favicon, as tall as the notice.

### Data

Everything is read from files at build time: one markdown file per episode, one record per series, the reading order as one file, nations and flags copied from the Talopedia.

- **Addresses** (Kirin, 7 December 2026: "a more intuitive system"). A numbered episode is at its series and its number, `/nichirin/s1e01/`, with no title in it, so a new title never moves the page, its pictures or a reader's place. Two episodes of one series that share a number carry a word after it (`s1e03-the-letter`, the series map's `tail`). An episode posted as two threads is one episode: the series map sends the second thread `into` the first (Akane Shikinami-Hoffmann S1E5, joined by Kirin on 7 December 2026). A meeting, a war room or a one-off has no number and goes by its name, `/meetings/kakugi-i/`.

---

## 2. The shelf

A recreation of the stripe.press shelf in our own code, type and covers. Nothing of Stripe's is copied: no fonts, covers, textures or text.

```
┌──────────────────────────────────────────────────────────────────────┐
│ [mark] Avium Anthology             Shelf  Compendium  Timeline  Editor│
│                                                                       │
│  …rthern Wall      NICHIRIN       Sundown        George Elw…          │  title row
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
- **Which books, and their order** (Kirin, 7 December 2026: "the shelf should only show a feature collection", "organize these properly for best browsing experience"). The shelf holds fifteen chosen series (nineteen at first; Station to Station, Blue Moon, The Engawa and GRUPPA KROVI were taken off the same day; the number is kept odd so that the first book stands exactly in the middle), listed in `src/content/orders/shelf.yaml`; every other series is in the Compendium. The list names them by importance and the shelf stands them from the middle out (Kirin, 7 December 2026: "arrange the books center to edge by importantness"): the first in the middle, the rest to its left and right in turn, so the least stand at the two ends. The shelf opens on the middle book, NICHIRIN. The ranking is ours until Kirin gives one: place in the main story first, then length. NICHIRIN; Beyond the Northern Wall and E.S.U either side of it; George Elwood and MAJESTY; Clair de Lune and Sundown; Clarity (the Mayu Kitta arc, renamed at Kirin's word, 7 December 2026) and In My Beginning Is My End; NCH Fubuki and Archer Maine; The Southern Question and TURULIA; VARAHMEHR and Die Toteninsel. Within a pair the side is chosen so that no two like cloths stand together. No label stands over the shelf.
- **A row with two ends** (Kirin, 7 December 2026: "Don't make it endless, have edges", with the stripe.press shelf as the example; the ring it replaces was mine). The first book stands at the left edge of the page when it is in focus and the last at the right edge when it is, and the row moves evenly between, so the book in focus crosses the screen as the row is gone through. A row shorter than the screen stands in the middle of it. Nothing can be moved past either end.
- **To the page's edges** (Kirin, 7 December 2026: "Why are some elements prevented from being at the edges of the page anyway"). On the first screen the bar, the title row, the books and the foot row keep only the gutter (18 to 40 px), not the 1240 px column. The focused cover's outer edge, its name and the foot row start on the same line.
- **Size** (Kirin, 7 December 2026: "Books can definitely be larger"). The books stand about 64% of the screen's height where the title row and foot row leave room, as on stripe.press.
- **Travel.** The shelf moves sideways by dragging it (it can be thrown), a sideways swipe or wheel, the arrow keys, and pressing a spine or a name. It settles with one book centred. A move that starts from rest gathers speed before it slows (Kirin, 7 December 2026: "needs to have a speed curve or something for smoothness"), and takes longer the further it goes; a throw, or a move begun while the shelf is already moving, only slows. Scrolling down does not move it: it scrolls the page, and the shelf is left behind. As it goes, it falls back a little slower than the page and its lamp goes down. The book in focus is remembered for the visit, so coming back from a series returns to it.
- **The book in focus** turns from spine to cover as it comes into focus, and its neighbours part to give it room. It faces the reader square and stands only a little in front of the spines, about a twentieth larger than they are, and the shelf is seen through a long lens (Kirin, 7 December 2026: "Our books also get too big when selected, and the perspective is weird").
- **Title row.** The focused series' name above the shelf, starting where its book's cover starts, with its neighbours' names dimmed and in italics to either side, sliding with the shelf. It is 60 px at most (Kirin, 7 December 2026: "make the titles smaller, like theirs, or else they're too close to the book").
- **Foot row** (Kirin, 7 December 2026). Left: the focused series, its nation with flag, the years it is set in, its episode count and its word count. Right: Read, alone. Nothing in the row is set in lowercase: the two counts are in capitals (18 EPISODES, 106,168 WORDS), the rest in capital case.
- **Read** opens the series page, where its episodes are; the plate on the cover travels into that page's opening still. The series page's own Read is the one that opens an episode.
- **Opening a book** (Episodes, or pressing the book in focus): the plate on its cover is the picture the series page opens on, so it travels there and grows into it, with no cut. Pressing any other book brings it into focus.
- **A link can name a book:** `/#nichirin` opens the shelf on it.
- **Phones:** the same shelf, fewer books in view, the focused book about two thirds of the width, swiped sideways.
- **Without WebGL, with reduced motion, and for screen readers:** the same series as a ledger. The ledger is always in the page; the shelf is drawn over it.

**The books.** Clothbound, drawn in 3D with real light and soft shadow.
- **Every spine is its own** (Kirin, 7 December 2026: "The books on the shelf are quite indiscernable right now, spine-wise", against the stripe.press shelf). A series record gives its book a cloth colour and a spine setting: one of six faces (Literata, Libre Caslon Condensed, Neue Montreal, IBM Plex Mono, Cardo, League Gothic), an ink, capitals or not, italic or not, tracking, and whether the name stands at the head of the spine or in its middle. Cloths run from near-black to bone and orange, and no book shares cloth, ink and face with the one beside it. A book with its own cover takes its cloth from the cover's edge beside the spine unless its record names one (Die Toteninsel's cover darkens toward its edges, so its record names the red at its middle), and its record names an ink from the cover's own (gold for Beyond the Northern Wall, black for NICHIRIN and Die Toteninsel, silver capitals for George Elwood; MAJESTY's spine is the cover's cobalt with its black capitals; E.S.U's is its cover's black with the blue capitals; Clarity's is the cover turned round, its red capitals on black, so that three red spines do not stand on one shelf).
- A series with no setting of its own keeps the plain rule: cloth colour from its key still, muted (one of eight bookcloth colours when the still is black and white or missing), and Literata in cream foil.
- The cloth has a weave that can be seen, as on the stripe.press shelf (Kirin, 7 December 2026: "Add book cover texture to books"): threads over and under, no two spun alike, standing up off the board so the lamp catches them. A series' own cover keeps its colours and takes the same relief.
- A pale ink is foil stamped into the cloth: it catches the lamp as the book turns. A dark or coloured ink is pigment, flat on the cloth.
- Spine: the series name running down it in its own face and ink, as large as the spine allows; the nation below and the Anthology mark at the foot, in the same ink, are the same on every book.
- Cover: the series name, the nation, the years, and the key still set into the cover as a plate.
- The key still is the first episode's banner until a series record names another. A series with no still has its name alone on the cover, set large, with the mark.
- **A series can have its own cover** (Kirin, 7 December 2026: "Implement custom book covers"). A finished picture in `covers/`, named for its series (`covers/beyond-the-northern-wall.png`), takes the place of the drawn cover whole: nothing is added over it, no plate, no lettering, no hinge. The spine matches the cover (Kirin, 7 December 2026: "Every spine should match its cover"): its cloth is the cover's ground and its name is in the colour and the nearest of the six faces to the cover's own lettering, set in the series record. A cover with no cloth in its record takes the colour of the picture's ground beside the spine. `npm run covers` makes them ready (`public/covers/`, `src/data/covers.json`).
- **A series with its own cover takes its picture from it** (Kirin, 7 December 2026: "Have series covers use crops from their book covers whenever possible. Avoid the title and any text though"). The picture at the top of the series page, in its ledger row and behind the shelf is a piece cut from the book's cover, clear of the title and every other piece of lettering. `covers/stills.json` names the piece for each cover; a cover with none named leaves the series with its first episode's still.
- Every book is 2:3, the proportions the cover art is made at (2000 by 3000), so a cover is never cropped or stretched.

**The room.** *(added)* One lamp over the book in focus, following it along the row, so the books far from it fall away into the dark. The board the books stand on is dark and polished and carries their reflections. Behind the shelf, the room takes the colour of the focused book's still, softly, once the shelf has stopped on it. The reader's pointer shifts the eye a few centimetres, so the shelf has depth to look into.

---

## 3. The reader

An episode opens like a film and reads like a book.

```
┌──────────────────────────────┐      ┌──────────────────────────────┐
│                              │      │ NICHIRIN S3E4   Eretz, 04:22 │  bar: where you are
│        [ the still,          │      │━━━━━━━━━━░░░░░░░░░░░░░░░░░░░░│  progress
│          full screen ]       │      │                              │
│                              │      │     04:30, 19 JULY 1930      │
│  NICHIRIN  S3E4              │  →   │     Old Court Building…      │  scene header
│  Bodysnatchers               │      │                              │
│  Nichirin · 18 to 19 July    │      │   Narration in the reading   │
│  1930 · 3,300 words          │      │   face, 62 to 68 characters  │
└──────────────────────────────┘      │   a line.                    │
                                      │                              │
                                      │ Mendel Shneerson │ Find her. │  speech
                                      └──────────────────────────────┘
```

- **Opening.** The banner still fills the screen at full strength with the series, the episode number and the title over it. As the reader scrolls, the still eases back, dims and softens into the backdrop, and the text rises over it.
- **The page takes its colour from the hour and from its pictures.** The backdrop glows faintly in the colour of the light at the hour of the scene being read (the hour is read from the scene's header; Avium's star is white-blue, so the low hours are violet and platinum, never gold) *(added)*. A scene with no hour takes the colour of the episode's own still. A picture has the page while it is on the screen. Picture colours are measured at build time.
- **Pictures inside an episode** are half again as wide as the text, centred on it, and stand still: nothing opens or closes as the reader scrolls. A tall one is held to the height of the screen. On a phone a picture runs edge to edge. Each rises into place once, the first time it is reached.
- **Scene headers are set one way, whatever way they were written.** The time small above, the place large below it, under a hairline. Writers head scenes many ways ("Akenau | 18:56, 14 February 1930", "Emmerich Institute. June 12th, 1930 12.32 PM.", "**7:45 PM**", "THE NEXT MORNING"); every one is read into a place and a time (`src/lib/heads.mjs`), and the time is always written the same: the clock as 18:56, the date as 14 February 1930, a place in capitals in capital case. The episode's own text is left as it was posted; the reading happens when the page is made. A short paragraph all in bold that is a time is a scene header too. The first time a header comes into view its hairline is drawn, the time comes up and the place sets itself letter by letter, and the bar at the top always shows the scene being read.
- **Speech stands apart from narration.** With room beside the text the speaker's name stands in the margin, right against the line, the way a script is set, and narration keeps the full measure; on a narrow screen the name goes above the line. A hairline runs down the left side of everything said *(added)*, so speech and narration never read as the same thing, and one speaker's run of lines is one unbroken hairline under one name. Quotation marks are set by the page round what is said, dim, the opening one hanging outside the line; they are not in the episode's text, and a speaker's run of lines closes only at its end. A name too long for the margin runs out under a fade.
- **Narration is italic and speech is upright, everywhere** (Kirin, 7 December 2026), whichever way a writer typed them: the reader sets it, the episode text is not changed. A narration paragraph typed in italics has them taken off and set by the page; what was typed upright inside it stays upright, and a word stressed inside plain narration stays italic and stands out in bold (700) and white (upright was tried and refused; 500 was too light). A line of speech typed all in italics is set upright; italics on part of a line stay. Nothing is left as a bold paragraph: one that is a time or place is a scene, a sound is a sound, an ending is an ending, a short line is set large and alone like a line the writer set as a header, a note in brackets is small text, and a long passage is narration. Bold inside a line (a shouted word) stays. Underlined and bold attendee labels are taken up by the attendee sheet, and a list of offices and bold names at the head of an episode is one too. Links back to Discord, bare links and struck-out words are taken out of the text itself (import/corrections.json, which also takes patterns). No link is left in an episode's text: linked words keep their words, and Discord pings are taken out.
- **A thing in the story, written or sent, is a marked block with one look per kind** (Kirin, 7 December 2026), whichever way the writer typed it (code block, block quote, inline code, an italic or bold paragraph). In the episode file it is a fenced block named for its kind: ` ```wire ` (telegram, cable, signal: monospace between two rules), ` ```hand ` (letter, note, card, diary or log entry: upright, inset, a rule down the left, the signature set right), ` ```document ` (report, order, ruling, article: sans in a ruled box), ` ```label ` (sign, plaque, file tab, crate marking, cover, headline: small spaced capitals in a box, centred), ` ```radio ` (broadcast, radio traffic: monospace, a blue rule down the left). `blocks.mjs` sets them; `import/tools/kinds.py` is the list that converted the first 61. Speech over a telephone or radio by a named speaker stays a line of speech with its `<< >>`. Words of a sign or note quoted inside a narration sentence stay in the sentence. The editor offers these five kinds and no raw code block or block quote.
- **Pictures are WebP at up to 2560 wide** (quality 86), with 1600 and 800 versions for smaller screens (Kirin, 7 December 2026: at 1600 they were blurred, since the opening still fills the screen and a double-density display needs about twice the width). `node scripts/import-discord.mjs --pictures` (with the usual flags for meetings and the war room) makes every picture again from its source and writes no episode text. Nichirin's own pictures that would show blurred are left out, to be made again (Kirin, 7 December 2026): an opening still under 2400 across, a picture in the text under 1600. The importer leaves them out and lists them; 33 were. Other writers' pictures stay whatever their size. `--missing-pictures` makes only the ones not there; `--out <folder>` writes the episode text to another folder for comparison and touches nothing else. An episode with no opening still opens on black with its title.
- **A paragraph set apart in italics stands upright and inset** (Kirin, 7 December 2026): where one writer typed an episode plain and a few paragraphs (a fifth or fewer) in italics, those are a thought, a memory, a verse or words on a page. In an episode typed in italics throughout, or one several people wrote, italics are a habit and mean nothing, so nothing is set apart there by typing: its letters and notes are marked blocks, found by reading (all 125 such episodes were read, 7 December 2026).
- **Speech a writer typed as prose is still speech.** A paragraph that is one quotation from end to end is set as a line with no name. A line filed under a stand-in speaker ("Side Character(s): Overseer: ...") is given to the name typed inside it; with no name inside, it stands without one. The quotation marks typed round either are taken off, since the page sets its own. Where a writer told a whole story that way ("Keep moving," her mother said quietly), the episode itself is rewritten into lines by hand: the speaker named, the words kept, a bare "she said" dropped, the manner or action kept in the line as a slanted aside, the writer's own way of doing it. The importer gives a stand-in's line to the name typed at its head, closes up emphasis that Discord shows and Markdown does not (`scripts/tidy-marks.mjs`), and every hand change is in `import/fixes.json`.
- **Small text** (Discord's `-# `) is read for what it is. Inside speech it is said under the breath: small and dim. On its own it is a small sound ("Thud. Thud. Thud."), the credit under an epigraph, a verse, a line after the ending, or plain small text.
- **Sounds.** A sound the writer set as a header ("CRACK!", "BANG! BANG! BANG!") is set loud: heavy, in the interface face, on one line, as large as its room allows and wider than the text if it needs it. It lands: each word hits in turn and the line shakes. A drawn-out one ("SCREEEEE!") streaks across a letter at a time. A small sound is set quietly, spaced and slanted, and comes a beat at a time.
- **Lines set large, epigraphs, endings.** A line the writer set as a header is set large and slanted, centred. An epigraph is the same, smaller, with its credit under it in the interface face. "To be continued" and its cousins are one small spaced line, and a card an episode ends on is its ending whatever it says ("SEE YOU SPACE COWBOY").
- **Notes from the writer to the forum** ("will write later", a correction of the line before) are not part of the story and are taken out, each one recorded in `import/fixes.json` so a fresh import leaves it out again.
- **The screen closes in on the text** *(added)*. While the text is being read it comes up out of the dark at the bottom of the screen and goes back into it at the top, and going down the page everything in the bar but the scene steps back; it returns on the way up or under the pointer.
- **Telegrams and letters** are set as documents on their own panel.
- **Scene breaks** are space and one short line. The divider images from the Discord posts are dropped.
- **Next.** The episode ends on the next episode's still. Scrolling on opens it into the next page with no cut. When the episode is on the main line, Next follows the main line.
- **Controls:** text size, previous and next (also the left and right arrow keys). The text size (a small A and a large one, five steps) is in the top bar of an episode, which stays on screen, so it can be changed at any point (Kirin, 7 December 2026); the line being read keeps its place on the screen when the size changes, and a step that cannot go further is dimmed. An episode's facts read in capitals, as on the shelf: its date, its words and its reading time at 240 words a minute (3–7 FEBRUARY 1933, 4,960 WORDS, 21 MIN).
- **Reading aids** (Kirin, 7 December 2026), all kept in the browser. They are not in the top bar: Kirin asked for a floating sidebar on the right. *The rail* is fixed at the right edge of an episode, half way down: a small A and a large A for the size of the text, and a third button that opens the Reading panel beside it. It fades back while the text is being read and comes forward under the pointer. *Reading:* Typeface (Serif, which is Literata; Sans, Neue Montreal; Dyslexic, OpenDyslexic), Spacing (Tight 1.5, Normal 1.7, Loose 1.95), Width (Narrow 34rem, Normal 41rem, Wide 50rem) and Line Reader. The typeface applies to everything in the text, scene headers included, and not to the title. *Line Reader:* the page dims but for a band three lines deep, which follows a mouse and without one stands a little above the middle of the screen. *Scenes:* the scene named in the top bar is a button; it drops a numbered list of the episode's scenes, the one being read marked, and pressing one goes to it. Either panel closes on Escape or a press outside it. Under 960px there is no room beside the text, so the rail is the one Reading button in the bottom right corner and the panel gains a Size row.
- **An attendee sheet is one grid**: occupation, name and nation each start on the same line down the whole roll (the rows used to size their own columns, so names drifted). A delegation listed with nobody named keeps its nation in the nation column, with the name left empty (Kirin, 7 December 2026).
- **The wordmark** in the top bar is Kirin's own (`public/brand.webp`, cut from the picture supplied 7 December 2026), in place of the icon and the name in plain text. The reader remembers how far each episode was read, in the browser only.
- **Posted layout is put right, site-wide** (Kirin, 7 December 2026, from Operation Knightfall). A scene header posted as several headers one straight after another (a place, a second place, a date) is set as one header. Prose posted a paragraph to a line with no empty line between is set as separate paragraphs, a speaker's lines keeping their name; short lines (verse, an address, a list) stay as posted.
- The body text itself never animates. Headers, sounds, pictures and endings arrive once each; narration and speech are simply there.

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

- Content width 1240px; reading column 62 to 68 characters; equal left and right edges on every page. The shelf's first screen is the exception: it runs to the gutter.
- Square corners everywhere. No pills, no shadows on interface parts; the only shadows are the ones the books cast.
- Sets of things are ledgers with aligned columns, the same column widths on every page that lists episodes. The shelf is the one place a set is shown as objects, because there the objects are the point.
- Stills are shown at their own proportions, never cropped to a common box, except the 16:9 thumbnail in a ledger row.
- *Marks.* (Kirin, 7 December 2026: "plenty of space beneath episode name for tags", "icons made yourself instead of emojis", no pills.) Under an episode's name in a ledger row stand the marks its writer gave it, in this order: Early Work (an old episode its writer no longer stands by; in the reading order it is Optional whatever the order's file says, and is not dimmed: Kirin, 7 December 2026), Crossover (more than one nation wrote it, a meeting or war room of several nations included; worked out, or set by hand), then the warnings: Violence (at length), Gore, Sexual Violence, Sexual Content, Suicide and Self-Harm, Abuse, Discrimination, Substance Use, Strong Language. The warnings took the place of Sensitive Content and PG-16 (Kirin, 7 December 2026: "more mainstream tag names, recognizable"); the 136 episodes that carried either were read in full that day and given their warnings in `import/warnings.json`, which the importer adds to a thread's own tags and the writers correct. A row with many marks takes a second line. The sign is coloured by kind and the words stay grey: Crossover in the star's blue, Violence and Gore red, the two sexual warnings pink, Suicide and Self-Harm and Abuse violet, the other three amber, Early Work grey (Kirin, 7 December 2026: "color code the tags too"). The marks stand wherever an episode is shown (Kirin, the same day): under the name in every ledger (in the Compendium, where room is short, as signs alone; a sign alone names itself in a small panel when pointed at), under the facts at the head of an episode, under the next episode's name at its foot, under a latest episode on the shelf page, and as signs alone at the end of a timeline cell's last line. Each is a sign drawn in straight lines on a 16 by 16 square and the words beside it, grey, with no box or fill (the signs do not move: Kirin, 7 December 2026). The marks are the thread's Discord forum tags, carried through by the importer. Certified Cinema and Story of the Week were given up and are dropped at import.
- Names never wrap or shrink; one too long for its place slides under an edge fade.

### Motion

- **Page change:** the picture the reader clicked travels into its place on the next page (a book cover into the series page), and the rest crosses through black in 300ms. **Into an episode** (Kirin, 7 December 2026: "a lot smoother", the picture "even if blank" expands to the whole screen): the still that was pressed, or the empty place of one, grows to fill the screen in 0.9s, gathering speed and settling (`cubic-bezier(0.62, 0, 0.12, 1)`), keeping its proportions, with the full picture coming up inside it at once and the opening words arriving as it lands. Only the pressed picture is named, at the press (`site.js`): naming every still on a list made the browser photograph hundreds of them before each change. The next episode's still, pressed before it has opened, opens the rest of the way and then goes.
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

## 5. The editor

Built 7 December 2026 from Kirin's outline. It is the one part of the site that puts use before looks: a tool row, the page, and the details beside it, laid out as the Talopedia's editor is because writers know that one. The page is set in the reader's own styles (`src/styles/text.css`, shared with the episode page), so what is written looks as it will be read. Every control is one height, the form's labels stand in one column, and messages and questions stand over the page.

### One reading, two users

- The reader marks what every piece of a posted episode is by reading it (`src/lib/remark-script.mjs`). The editor runs that same code in the browser (`src/lib/script.mjs`), so an episode opened in the editor is exactly what the reader shows. Nothing in the reading touches a file: the picture sizes and attendee lists are handed in.
- An episode the editor saves says what each piece is and is read by the letter, with no guessing: `format: 2` in its front matter. The forms: `# Place | Time` for a scene; `Name: line` for speech where the name is in the cast, `Name: -# line` under the breath, `[says] line` with no name; `[sound]`, `[sfx]`, `[large]`, `[epigraph]`, `[credit]`, `[end]`, `[after]`, `[small]`, `[verse]`, `[aside]` at the head of a paragraph; `[tell]` for narration that would otherwise read as one of those; the fenced kinds (`wire`, `hand`, `document`, `label`, `radio`, `roll`, `forces`) and ` ```attendees ` (`venue: place`, then `occupation | name | nation, nation`, and `= Heading`); a picture alone; `---`. Inside a line `*this*` is stress and `~~this~~` stands upright. HTML typed into such an episode is words, never markup.
- Posted episodes are not rewritten. One becomes `format: 2` the first time it is saved from the editor.
- **The proof** is `npm run check`. `scripts/check-format.mjs` reads every episode into blocks, writes it back in those forms, and requires the page made from what was written to be the page made from the episode as it stands, the blocks to read back the same, and the editor's own page to hand back the same blocks: 314 of 314 on 7 December 2026. `scripts/check-rules.mjs` proves who may do what and what a save comes to.

### The page

A block is one of: Narration, Speech, Set Apart, One-Liner, Sound, Quiet Sound, Epigraph, Credit, Verse, Small Text, Ending, After The Ending; Scene, Scene Break, Picture; Telegram, Handwriting, Document, Sign, Transmission; Attendees. A roll or a list of forces from an imported war room is shown and can be moved or removed, not rewritten. Inside a line: Stress, Bold, and Upright (in narration).

- **Tool row:** File, Undo, Redo, Stress, Bold, Upright, the kind of the piece the caret is in (pressing it changes the kind), Insert, then on the right what state the work is in, Details, and Save (Publish on the site).
- **Typing:** Enter makes a new piece; `Name: ` at the head of a paragraph makes it that person's speech; `# ` opens a scene; `---` is a scene break; Enter at the end of a line of speech starts the next line and asks who speaks; Enter on an empty piece, or Backspace at the head of one, makes it narration. Shift and Enter is a line break. A letter or a telegram keeps its lines as typed.
- **Who speaks.** A line's name is pressed to change it. The list offers, in order, whoever spoke before the last speaker (lines alternate), this episode's speakers, this series', the writer's own nation's, then everyone who has spoken on the site; typing narrows it, Enter, Tab or a colon takes the marked name or the name typed. Under The Breath is on the same list. A person may speak under a name that is not theirs (Kirin, 7 December 2026: Cassandra Conway is also the Maiden in White; someone disguised or unseen): the Details list every speaker in the episode with who they are, kept in the episode as `as`, and `src/data/characters.json` holds the standing ones by hand.
- **A scene** is typed where it stands: the time above, the place under it. The time is put in the reader's one form when the field is left (7:45 pm, 19 july 1930 becomes 19:45, 19 July 1930).
- **Pasting.** Text copied from Discord or a document is read the way a posted episode is, so a pasted story arrives as scenes, speech, sounds and the rest; a document's italics and bold are kept. A picture can be pasted or dropped onto the page.
- **Pictures.** The browser makes each one WebP at most 2560 wide (or sends it as it came where it cannot). `scripts/media.mjs` makes the 1600 and 800 versions and the thumb and measures it, before every build and after every save on the dev server. A replaced picture gets a new name, and a picture nothing uses any more is taken out.
- **Details:** Series (or a new one), Season and Episode (both empty for an episode known by its title), Title, Authors, Written For, Banner, Series Still, Tags, Speakers, and what follows from them: the address, when it is set, the words. When it is set comes from the scenes unless the episode had dates given by hand.
- **Drafts** are kept in the browser as the writer types, pictures included, and nothing is asked when leaving: unsaved work comes back as a draft. Delete Draft under File throws it away.
- Under 1040px the Details stand above the page, shut until asked for; under 760px the tool row is two rows.

### Who may do what

`src/lib/rules.mjs` (Kirin, 7 December 2026), asked by the editor to show only what a person can do and by the server before it commits:

- The overseer may do anything.
- A writer may add a story or a series and change their own stories, and what they save is live at once. A story belongs to whoever owns its arc, the series' `owner`; a crossover in someone's arc is theirs, and its co-authors cannot change it. On a shelf with no owner (Standalones) a story is its first author's.
- A writer may add and change their own nation's meetings. A meeting of several nations and the War Room are the overseer's.
- Of a series' record a writer may change its still. Its book's cover, cloth and spine, where it stands in the Compendium and its name are the overseer's.
- A writer's byline names their own nation, with whoever else wrote.

Meetings and wars are still played on Discord and filed by the archiver. Stories are written here.

### Saving

A save is worked out by `src/lib/saving.mjs`: the files written, the folder moved when an address changes, the pictures no longer used. On the dev server the server itself writes them, as the overseer (`scripts/dev-editor.mjs`). On the site they go to the Anthology's own server (`server/worker.js`, a Cloudflare Worker), which reads the registry's sign-in with the registry's secret, checks the rules, and commits to main as the registry's GitHub App; the site rebuilds. Until that server is deployed (`src/lib/server.mjs` holds its address) the published editor stays shut. At the foot of an episode, Edit shows for whoever may change it.

### Live writing

Kirin, 7 December 2026: live crossover writing happens on the site, where people can watch, with no set turns ("Set turns goes against creativity"; "Don't make it like a game. It's collaborative live writing"), and with no Discord channel.

- The owner of an arc opens a session from File with a series, a title and the writers. Everyone in it may write and post whenever they like; the beats stand in the order they arrived.
- **What writers have:** who is here and who is writing now; Ping, to tell someone it is over to them (on its own, or with a post: Then Ping); Raise Hand, to say they want in, which comes down when they post. A beat posted while someone is writing appears above their own at once. A ping changes the tab's title and shows the browser's notice when the tab is not being looked at.
- **The host** is whoever opened it: they add and remove writers, may fix, move or remove any beat, and end or resume the session. A writer may fix or remove their own beats.
- **Watching.** `/live/?id=` opens for anyone: the episode in the reader's look, each beat arriving as it is posted, with no names, hands or counts. While a session runs the bar carries a Live mark that opens it.
- **Ending.** The host ends the session and opens it as an episode: a draft on the desk, bylined to everyone who posted, to be given a banner and published. Pictures are added then, not during the session.
- A session is one Durable Object on the server (`Room` in `server/worker.js`); it keeps the beats and passes the pings and hands along, and enforces nothing but who may fix what.

## 6. Not this

No light cream or beige. No card grids. No rounded corners or pills. No gradient washes. No uppercase tracked label above every heading. No middle-dot strings as decoration (the foot row's facts are the one list of that kind). No arrow glued to link text. No fade-in on every section. No explainer copy. No ornaments from the Discord posts. Nothing of Stripe's own design beyond the idea of the shelf.

## 7. Build

Astro, static, GitHub Pages, as the Talopedia.

- **three.js** for the shelf only, loaded on the home page alone.
- **GSAP** (ScrollTrigger, SplitText, Flip; all free) for scroll-linked motion and text, and **Lenis** for smooth scrolling.
- **Astro's view transitions** for page changes.
- **React Bits** as the reference for effects, ported by hand without React as on RBRWT: ScrollExpand (Next), DecryptedText (scene headers), SplitText (titles), GradualBlur (the bar's edge). Licence: MIT with the Commons Clause, which allows use in a site.
- Images are prepared at import: each still in three widths, its colour measured, its size recorded so nothing shifts while loading.

Data work with no visual side, to do first: drop the 490 divider strips (13 of them were taken as banners); series records; the main-line file; one "set" date per episode that ignores flashbacks; nations and flags from the Talopedia.

Skills installed in `.claude/skills/` for this build: Anthropic's `frontend-design` and GreenSock's seven official GSAP skills.

## 8. Decisions

Answered by Kirin, 7 December 2026.

1. **Cover design.** Cloth, title and the key still as a plate.
2. **Renderer.** three.js.
3. **Theme.** Dark only.
4. **Looking at my own work.** Yes: each page is checked in a browser before it is shown.

Still open:

- **The first book.** The shelf opens on Akane Shikinami-Hoffmann, because it is first on the main line. It has no still, so the first cover a visitor sees is type alone.
- **Meetings and war rooms** on the main line have no page yet.

# Bandsheet

One setlist, a part for every player. A single static page: paste chord sheets / tabs from anywhere, add the instruments of the band, and
each player gets their part in the right key, on their phone through a link or as a compact **A4 booklet** (two A5 pages per landscape side,
dashed fold line, saddle-stitch page order). Nothing is uploaded: a share link carries the whole setup in its URL.

*(Formerly called tabsprint. Songs saved in the browser under the old name still load.)*

**Use it:** open `index.html` in any browser. No server, no install, works offline.

Vocabulary: **shape** = the chord shapes being fingered (named like a key: "A shapes"), **capo** = capo fret,
**key** = how the song sounds. Always: **key = shape + capo** (plus the tuning's offset from standard).

1. **Tab**: paste it on the left. Its shape is detected from the chords (editable). Set the **capo** or the **key**; the other follows.
   *Edit larger* opens a full-screen editor with a preview, a gutter showing how each line is read, and cleanup tools (undo works).
2. **Instruments**: the cards in the bottom bar. Click one to select it and open its settings. The selected instrument is the one shown and printed.
   - **Lyrics only** leaves out chords and tab. Names like `vox`, `vocals`, `voice`, `singer` or `lyrics` turn it on.
   - **Tuning**: a preset or notes like `B-E-A-D-F#-B`.
   - **Capo** and **shape**: set one and the other is computed to match the song key. Set both to play in another key; the card shows the interval.
   - **Reference** (★, one per song): the other instruments follow this one's key (the *reference key*) instead of the song key. The song key
     does not change. Its empty shape and capo default to the tab's. Lyrics-only instruments can't be the reference.
3. **Setlist**: one tab per song at the top, each with its own instruments. **+ Song** copies the current instruments; ← → reorder, × removes.
   Instruments with the same name in several songs share one booklet, in setlist order. Renaming applies to every song; tuning, capo and shape stay per song.
4. **Full screen** shows one instrument (the default on a phone); **Jam mode** shows two side by side, aligned by section. Esc closes either.
   In full screen, *Edit* goes to the editor.
5. **Print…** (Ctrl/Cmd+P prints the same sheets). The view shows the paper settings to use in the print dialog.
   - **Layout**: *Booklet* (A4 landscape, two A5 pages per side, arranged for folding; print duplex, flip on the short edge), *Side by side*
     (two pages per A4, no folding), *A4 portrait* (one page per A4, in one or two columns), or *Auto* (booklet if 3+ pages, else side by side).
   - **Allow splitting sections**: a section can continue in the next column or on the next page, so no space is left empty. Off by default:
     a section that doesn't fit moves there whole. Chords stay with their lyric line and tab blocks stay in one piece.
   - **View** switches the preview between the printed sheets and reading order. Printing is not affected.
   - **Max / min font**: text shrinks to fit the width, down to the minimum; longer lines wrap with their chords.
   - **QR code**: printed at the top right of each song's first page. See below.
6. **Copy link** (top bar) copies a link holding all songs and settings; opening it replaces the songs in that browser, after asking. *Copy link* in
   full screen or jam mode opens that instrument directly. Links are snapshots, not live sync, and can get long (a warning shows from 8 KB).
7. **Export / Import config** saves and loads everything as a `.json` file. **Report a bug** (footer) opens a GitHub form and downloads that file to attach.
   It contains your tab text, so leave out anything private.

## QR code

The code holds the song itself (tab, instruments, print options) in the link, so nothing is uploaded and it works for any print. Scanning it opens the printed
instrument full screen; *Edit* lets you change the song and print it again. The song is added to the setlist in that browser, or just
opened if an identical one is there. After an edit, the old print still opens the old version.

The more text, the bigger the code (about 3 to 5 cm). Songs that don't fit (very roughly 80+ lines of chords and lyrics) print without one, and the print view says so.
When the app runs from a local file, codes point to the hosted page (`SITE` in `app.js`).

Settings persist in the browser's localStorage.

## What the parser understands

Section headers (`[Verse 1]`, `Chorus:`, `(Bridge)`, `{start_of_chorus}`), chord-over-lyric lines, chord-only lines with
`|`, `x2`, `N.C.`, `Intro:` labels, slash/extended chords, ChordPro (`Hel[C]lo`), Ultimate-Guitar `[ch]` markup, ASCII tab
blocks (kept intact), `Capo`/`Tuning`/`Key` remarks (URLs dropped), a title / `by Artist` header, and header-less sheets
(blank lines separate stanzas). Invisible characters that web pages hide in copied text (zero-width spaces, BOMs, soft hyphens, odd spaces) are stripped first. Chords are matched against a whitelist of suffixes, so lyrics like "Dad says Gone are the
days" aren't mistaken for chords.

## Limits

* ASCII-tab fret numbers are printed as in the source (not re-fretted for other tunings or transpositions).
* A lone `A` lyric line, or a lyric made only of chord-like words (`A E`), is read as chords.
* Chord alignment relies on a monospace font (Courier New by default).

## Dev

**After editing a script, run `npm run stamp`.** The host (GitHub Pages behind a CDN) caches scripts for hours but
`index.html` for only minutes, so without a version in the script URLs a browser can mix a new page with an old script and half-work
(buttons silently dead). `stamp` writes a content hash into the `<script src="app.js?v=…">` URLs; `npm test` fails if it is stale.

`bandsheet.js` is the dependency-free core (parser, transposition, layout, booklet imposition, HTML output) and also runs
under Node; `app.js` is the UI; `qr.js` is the QR encoder. `npm test` runs the core tests.

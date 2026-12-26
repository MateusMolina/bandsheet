(function () {
  'use strict';
  const T = window.Bandsheet, QR = window.BandsheetQR;
  const SITE = 'https://pub.mmolina.me/bandsheet/';   // where printed QR codes point when the app runs from a local file
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const STORE = 'tabsprint.v1';   // the app used to be called tabsprint; the key stays so saved songs survive the rename

  const EXAMPLE = `Little Lantern
by The Example Band
Tuning: Drop D   Capo 2

[Intro]
| Dm  Bb | F  C | x2

[Riff]
e|-----------0-----|
B|---------3---3---|
G|-------2-------2-|
D|-0---0-----------|
A|-----------------|
D|-----------------|

[Verse]
Dm                Bb
Carry the little lantern down the hill
F                 C
Nobody's watching but the whippoorwill
Dm              Bb          Gm7   A7
Every step is lighter than the last

[Chorus]
Bb        F
Shine, shine, shine on me
C/E       Dm
Light the way back home (x2)

[Verse]
Dm                Bb
Morning comes in over the glass
F                 C
Dad says "Gone are the days that pass"

[Chorus]
Bb        F
Shine, shine, shine on me
C/E       Dm
Light the way back home (x2)
`;

  let nextId = 1, nextSong = 1;
  const newGuitar = (n) => ({ id: nextId++, name: n || 'guitar', chords: true, tuning: 'standard', capo: '', shape: '' });
  // names that mean "sings the words": typing one turns on "lyrics only" (so you don't have to tick it every time)
  const VOCAL_NAME_RE = /^(vox|voc|voice|singer|lyrics)/i;
  /** A name no instrument has in any song, so a new instrument never silently becomes another song's instrument. */
  function freshInstrumentName() {
    const used = new Set(state.songs.flatMap((sg) => sg.instruments.map((i) => (i.name.trim() || 'instrument').toLowerCase())));
    for (let n = 1; ; n++) { const nm = n === 1 ? 'instrument' : 'instrument ' + n; if (!used.has(nm)) return nm; }
  }
  // a song = one baseline tab + its own instrument configuration
  const newSong = (instruments) => ({
    id: nextSong++, text: '', title: '', artist: '',
    base: { shape: '', capo: 0, key: '' }, // the tab: shape ('' = detect) + capo -> key, or key -> capo
    ref: null,                             // id of the reference instrument, whose shape/capo set the song key (null = the tab does)
    instruments: instruments || [newGuitar('guitar')],
  });

  const state = {
    songs: [newSong()], cur: 0, activeKey: null,
    collapse: false, notes: true, qr: true, maxFont: 9.5, minFont: 7.5, layout: 'auto', split: false, printAll: false,
    editorPreview: true,       // the large editor shows a live preview next to the text
    view: 'sheets',            // preview only: 'sheets' = as printed (booklets imposed for folding), 'read' = pages in reading order
    jamA: null, jamB: null, jamFont: 15,
  };
  const cur = () => state.songs[state.cur];
  const isPortrait = () => state.layout === 'a4' || state.layout === 'a4-2col';
  /** Which booklet an instrument card stands for: its (case-insensitive) name, shared by every song that has such an instrument. */
  const instKey = (i) => 'n:' + (i.name.trim() || 'instrument').toLowerCase();

  // Only data saved in the old format (instrument.key = what is now "shape") needs migrating.
  function normInstrument(i) {
    if ('key' in i) { i.shape = i.key || ''; delete i.key; if (i.shape || !i.capo) i.capo = ''; }
    i.shape = i.shape || '';
    if (i.capo === undefined || i.capo === null) i.capo = '';
    return i;
  }
  /** Replace the whole app state from a saved/imported object. Returns false if it isn't a usable config. */
  function applyState(s) {
    if (!s || typeof s !== 'object') return false;
    let songs;
    if (Array.isArray(s.songs) && s.songs.length) songs = s.songs;
    else if (Array.isArray(s.instruments) && s.instruments.length) {   // saved before setlists existed: one flat song
      songs = [{ text: s.text, title: s.title, artist: s.artist, base: s.base, instruments: s.instruments, baseKey: s.baseKey }];
      if (s.active) state.activeKey = 'i' + s.active;
    } else return false;
    for (const k of ['collapse', 'notes', 'qr', 'maxFont', 'minFont', 'layout', 'split', 'printAll', 'view', 'editorPreview', 'jamA', 'jamB', 'jamFont', 'activeKey']) if (k in s) state[k] = s[k];
    state.songs = songs.map((sg, n) => {
      const base = Object.assign({ shape: '', capo: 0, key: '' }, sg.base || {});
      if (sg.baseKey) base.shape = sg.baseKey;
      const ins = sg.instruments && sg.instruments.length ? sg.instruments : [newGuitar('guitar')];
      const instruments = ins.map(normInstrument);
      return { id: n + 1, text: String(sg.text || ''), title: String(sg.title || ''), artist: String(sg.artist || ''), base, ref: instruments.some((i) => i.id === sg.ref) ? sg.ref : null, instruments };
    });
    state.cur = Math.max(0, Math.min(state.songs.length - 1, s.cur || 0));
    nextSong = state.songs.length + 1;
    nextId = Math.max(0, ...state.songs.flatMap((sg) => sg.instruments.map((i) => i.id || 0))) + 1;
    return true;
  }
  function load() {
    try { applyState(JSON.parse(localStorage.getItem(STORE) || 'null')); } catch (e) { /* storage unavailable or corrupt: start fresh */ }
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ } }

  const noteOptions = (cur, autoLabel) =>
    `<option value="">${esc(autoLabel)}</option>` + T.NOTE_NAMES.map((n) => `<option value="${n}"${n === cur ? ' selected' : ''}>${n}</option>`).join('');
  // set an input's value without disturbing someone who is typing in it
  const setVal = (el, v) => { if ((el.disabled || document.activeElement !== el) && String(el.value) !== String(v)) el.value = v; };

  // ── instrument cards (of the current song) ──
  function tuningOptions(cur) {
    const presets = Object.keys(T.TUNINGS);
    const isPreset = presets.includes(cur);
    return presets.map((k) => `<option value="${k}"${k === cur ? ' selected' : ''}>${k}</option>`).join('') +
      `<option value="custom"${isPreset ? '' : ' selected'}>custom…</option>`;
  }
  let openId = null;   // the card whose settings popover is open (not saved; at most one)
  function cardHtml(i) {
    const custom = !Object.keys(T.TUNINGS).includes(i.tuning);
    return `<div class="card${i.id === openId ? ' open' : ''}" data-id="${i.id}" tabindex="-1">
      <div class="head"><input type="text" class="nm" data-f="name" value="${esc(i.name)}" aria-label="Instrument name">
        <span class="cpg" data-pages></span></div>
      <div class="csum" data-sum></div>
      <div class="cbody">
        <label class="chk"><input type="checkbox" data-f="lyricsOnly"${i.chords ? '' : ' checked'}> Lyrics only</label>
        <label class="chk" title="Play the song in another key: the other instruments follow this one's key. The song key does not change."><input type="checkbox" data-f="isRef"${cur().ref === i.id ? ' checked' : ''}> Reference: others follow its key</label>
        <div class="grid" data-chordfields>
          <label>Tuning <select data-f="tuningSel">${tuningOptions(i.tuning)}</select></label>
          <label>Capo <input type="number" min="0" max="12" data-f="capo" value="${i.capo}" title="Empty = auto"></label>
          <label class="full" data-customwrap style="${custom ? '' : 'display:none'}">Notes, low to high
            <input type="text" data-f="tuningCustom" value="${custom ? esc(i.tuning) : ''}" placeholder="B-E-A-D-F#-B"></label>
          <label class="full">Shape
            <select data-f="shape">${noteOptions(i.shape, 'Auto')}</select></label>
        </div>
        <div class="ro" data-ro></div>
        <div class="rmrow"><button type="button" class="small" data-act="rm">Remove instrument</button></div>
      </div>
    </div>`;
  }
  function renderCards() {
    if (!cur().instruments.some((i) => i.id === openId)) openId = null;
    $('insts').innerHTML = cur().instruments.map(cardHtml).join('');
    syncCards();
    placePopover();
  }
  function syncCards() {
    for (const card of $('insts').children) {
      const i = cur().instruments.find((x) => x.id === +card.dataset.id);
      card.querySelector('[data-chordfields]').style.opacity = i.chords ? '' : '.4';
      card.querySelectorAll('[data-chordfields] select, [data-chordfields] input').forEach((el) => { el.disabled = !i.chords; });
      const rc = card.querySelector('[data-f=isRef]');
      rc.checked = cur().ref === i.id; rc.disabled = !i.chords;
    }
  }

  $('insts').addEventListener('input', onCard);
  $('insts').addEventListener('change', onCard);
  $('insts').addEventListener('click', (e) => {
    const card0 = e.target.closest('.card');
    if (card0 && !e.target.closest('.cbody')) {   // click a card: select it and toggle its settings (clicking the name only opens them)
      const id = +card0.dataset.id;
      openId = openId === id && !e.target.closest('[data-f=name]') ? null : id;
      syncOpen();
      return;
    }
    const b = e.target.closest('[data-act=rm]');
    if (!b) return;
    const id = +b.closest('.card').dataset.id;
    const song = cur();
    if (song.instruments.length === 1 && !confirm('Remove the last instrument?')) return;
    song.instruments = song.instruments.filter((x) => x.id !== id);
    if (song.ref === id) song.ref = null;
    openId = null;
    renderCards(); update();
  });
  function syncOpen() {
    for (const c of $('insts').children) c.classList.toggle('open', +c.dataset.id === openId);
    placePopover();
  }
  /** Keep the popover inside the window: cards near the right edge open it leftwards. */
  function placePopover() {
    const c = $('insts').querySelector('.card.open');
    if (!c) return;
    c.classList.remove('right');
    if (c.getBoundingClientRect().left + 270 > innerWidth) c.classList.add('right');
  }
  const closeCards = () => { if (openId !== null) { openId = null; syncOpen(); } };   // the card stays selected
  $('insts').addEventListener('focusout', (e) => { if (openId !== null && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.card.open'))) setTimeout(() => { if (!document.activeElement.closest || !document.activeElement.closest('.card.open')) closeCards(); }, 0); });
  document.addEventListener('mousedown', (e) => { if (openId !== null && !e.target.closest('.card.open')) closeCards(); });
  function onCard(e) {
    const card = e.target.closest('.card');
    const f = e.target.dataset.f;
    if (!card || !f) return;
    const i = cur().instruments.find((x) => x.id === +card.dataset.id);
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (f !== 'name') selectCard(card);      // changing a card's settings selects it (a rename keeps the selection, below)
    if (f === 'name') {
      const was = instKey(i);
      // An instrument is the same instrument in every song when the name matches, so a rename applies to all of
      // them (otherwise it would split off a new booklet). Everything else on a card stays per song. Runs on every keystroke,
      // so it matches on the previous name, which all songs share, even if the field is momentarily empty.
      const toVocal = !VOCAL_NAME_RE.test(i.name.trim()) && VOCAL_NAME_RE.test(v.trim());   // only when it *becomes* a vocal name
      for (const sg of state.songs) if (sg !== cur()) for (const x of sg.instruments) if (instKey(x) === was) { x.name = v; if (toVocal) x.chords = false; }
      i.name = v;
      if (toVocal && i.chords) { i.chords = false; card.querySelector('[data-f=lyricsOnly]').checked = true; syncCards(); }
      if (state.activeKey === was) state.activeKey = instKey(i);   // the selection follows a rename
    }
    else if (f === 'lyricsOnly') { i.chords = !v; }
    else if (f === 'isRef') { cur().ref = v ? i.id : null; }
    else if (f === 'capo') i.capo = v === '' ? '' : Math.max(0, Math.min(12, parseInt(v, 10) || 0));
    else if (f === 'shape') i.shape = v;
    else if (f === 'tuningSel') {
      const wrap = card.querySelector('[data-customwrap]');
      if (v === 'custom') {
        let c = i.tuning;
        try { c = T.parseTuning(i.tuning).notes.join('-'); } catch (err) { /* keep */ }
        i.tuning = c; wrap.style.display = ''; card.querySelector('[data-f=tuningCustom]').value = c;
      } else { i.tuning = v; wrap.style.display = 'none'; }
    } else if (f === 'tuningCustom') { i.tuning = v; }
    syncCards();
    update();
  }

  // ── per-song derived data ──
  const pcache = new Map();
  function parsedOf(song) {
    const c = pcache.get(song.id);
    if (c && c.text === song.text) return c.s;
    const s = T.parse(song.text);
    pcache.set(song.id, { text: song.text, s });
    return s;
  }
  /** Everything derived from one song's settings: its tab's key/shape/capo and each instrument's. */
  function infoOf(song) {
    const s = parsedOf(song);
    const det = T.detectKey(s);
    // base = the song key (the tab's own); target = the reference key the other instruments follow (= base unless a reference is set)
    const { base, target, ref } = T.resolveWithReference(song.base, det, song.instruments, song.ref);
    const res = new Map(song.instruments.map((i) => [i.id, ref && ref.id === i.id ? T.resolveInstrument(ref, base) : T.resolveInstrument(i, target)]));
    return { song, s, det, base, target, res, refId: ref ? ref.id : null, meta: { title: song.title || s.title || 'Untitled', artist: song.artist || s.artist || '' } };
  }
  const setup = () => infoOf(cur());   // the song being edited (used by jam mode too)
  // ── QR code on the printed pages: a link holding just that song, opening that instrument ──
  const qrDigits = new Map();   // song id -> { key, digits }
  const qrCodes = new Map();    // link -> code
  function qrOf(song, inst) {
    if (!state.qr || !song.text.trim() || typeof CompressionStream === 'undefined') return null;
    const key = T.songKey(song) + JSON.stringify([state.collapse, state.notes, state.maxFont, state.minFont, state.layout, state.split]);
    const c = qrDigits.get(song.id);
    if (!c || c.key !== key) {   // compressing is asynchronous: leave the code out for now and render again when it is ready
      const mine = { key, digits: null };
      qrDigits.set(song.id, mine);
      T.encodeSong(song, state).then((d) => { mine.digits = d; if (qrDigits.get(song.id) === mine) update(); });
      return null;
    }
    if (!c.digits) return null;
    const local = !/^https?:$/.test(location.protocol) || /^(localhost|127\.|\[::1\])/.test(location.hostname);
    const link = (local ? SITE : location.origin + location.pathname) + '#' + new URLSearchParams({ i: inst.name.trim() }) + '&q=';
    if (!qrCodes.has(link + c.digits)) {
      if (qrCodes.size > 200) qrCodes.clear();
      qrCodes.set(link + c.digits, QR.encode(link, c.digits, T.constants.QR_MAX_VERSION));
    }
    return qrCodes.get(link + c.digits);
  }
  const partOf = (info, inst) => {
    const r0 = info.res.get(inst.id);
    return {
      sections: T.applyInstrument(info.s, inst, r0.shift, state.collapse),
      meta: { qr: qrOf(info.song, inst), title: info.meta.title, artist: info.meta.artist, instName: inst.name.trim() || 'instrument',
              desc: T.describe(inst, r0, info.base), notes: state.notes ? info.s.notes : [] },
    };
  };

  // ── preview ──
  let timer = null, pendingScroll = false, lastResult = [], lastBySong = new Map();
  function update() { clearTimeout(timer); timer = setTimeout(render, 80); }

  function render() {
    save();
    const multi = state.songs.length > 1;
    const mine = setup();
    const { s, det, base, res } = mine;
    const song = cur();
    const infos = state.songs.map((sg) => (sg === song ? mine : infoOf(sg)));

    // mode chrome
    $('baseHead').textContent = multi ? `Song ${state.cur + 1} tab` : 'Tab';

    // baseline controls: shape + capo -> key, or key -> capo
    $('baseShape').innerHTML = noteOptions(song.base.shape, `Auto${det ? ` (${det.name}${det.minor ? 'm' : ''})` : ''}`);
    $('baseKey').innerHTML = noteOptions(song.base.key, `Auto (${base.keyText})`);
    const bc = $('baseCapo');
    bc.disabled = !!song.base.key; // capo is derived when the key is given directly
    setVal(bc, base.capo);
    $('baseNote').textContent = song.base.key
      ? `${base.shape} shapes need capo ${base.capo} for key ${base.keyText}.`
      : `${base.shape} shapes + ${base.capo ? `capo ${base.capo}` : 'no capo'} = key ${base.keyText}.`;
    $('title').placeholder = s.title || 'Untitled';
    $('artist').placeholder = s.artist || '';

    // instrument cards: show what is computed
    for (const card of $('insts').children) {
      const i = song.instruments.find((x) => x.id === +card.dataset.id);
      const r0 = res.get(i.id);
      const ro = card.querySelector('[data-ro]');
      const input = card.querySelector('[data-f=tuningCustom]');
      let bad = false;
      if (i.chords) { try { T.parseTuning(i.tuning); } catch (err) { bad = true; } }
      if (input) input.classList.toggle('bad', bad);
      const capoEl = card.querySelector('[data-f=capo]');
      const shapeEl = card.querySelector('[data-f=shape]');
      if (i.chords) {
        const isRef = i.id === mine.refId;   // the reference defaults to the tab's own shape and capo
        shapeEl.options[0].textContent = isRef ? `Tab (${base.shape})` : `Auto (${T.resolveInstrument(Object.assign({}, i, { shape: '' }), mine.target).shape})`;
        setVal(capoEl, i.capo);
        capoEl.placeholder = isRef ? `tab ${r0.capo}` : r0.capoAuto ? `auto ${r0.capo}` : '';
      }
      card.querySelector('[data-sum]').textContent = (i.id === mine.refId ? '★ ' : '') + (!i.chords ? 'lyrics only'
        : `${r0.shape} shapes${r0.capo ? ' · capo ' + r0.capo : ''}${r0.interval ? ' · ' + r0.keyText : ''}`);
      if (!i.chords) ro.innerHTML = `Key <b>${esc(r0.keyText)}</b> (the ${r0.against})`;
      else if (bad) ro.textContent = 'Unknown tuning. Use notes like B-E-A-D-F#-B.';
      else ro.innerHTML = `<b>${esc(r0.shape)}</b> shapes${r0.capo ? ` + capo <b>${r0.capo}</b>` : ''} = ` +
        (r0.interval ? `key <b>${esc(r0.keyText)}</b>: <span class="iv">${esc(r0.intervalText)}</span>` : `key <b>${esc(r0.keyText)}</b> (the ${r0.against})`) +
        ` · ${r0.shift ? `chords shifted <b>${r0.shift > 0 ? '+' : ''}${r0.shift}</b>` : 'chords as in the tab'}`;
    }

    // books: one per instrument *name*, spanning all songs that have an instrument of that name
    const books = [];
    const byKey = new Map();
    infos.forEach((info, si) => {
      for (const inst of info.song.instruments) {
        const nm = inst.name.trim() || 'instrument';
        const k = 'n:' + nm.toLowerCase();
        if (!byKey.has(k)) { const b = { key: k, name: nm, items: [] }; byKey.set(k, b); books.push(b); }
        byKey.get(k).items.push({ info, inst, si });
      }
    });
    const opts = { maxSize: state.maxFont, minSize: state.minFont, layout: state.layout, split: state.split };
    const results = books.map((book) => {
      const items = book.items.filter((it) => it.info.s.sections.length);
      const r = items.length ? T.renderBook(items.map((it) => partOf(it.info, it.inst)), opts)
        : { html: '', pages: 0, sheets: 0, sides: 0, mode: 'flat', size: 0, ranges: [] };
      return { book, items, r };
    });
    const hasContent = results.some((x) => x.r.pages);
    if (!results.some((x) => x.book.key === state.activeKey)) state.activeKey = results[0] && results[0].book.key;
    const act = results.find((x) => x.book.key === state.activeKey);

    $('sheets').innerHTML = results.map((x) => `<div class="grp" data-key="${esc(x.book.key)}"><div class="v-print">${x.r.html}</div><div class="v-read">${x.r.htmlReading || ''}</div></div>`).join('');
    document.body.dataset.view = state.view;
    // the paper orientation is fixed in the document, never toggled around print()
    $('pageSize').textContent = isPortrait() ? '@page { size: A4 portrait; margin: 0; }' : '';
    $('view').value = state.view;
    $('sheets').querySelectorAll('.grp').forEach((g, k) => {
      const active = g.dataset.key === state.activeKey;
      g.classList.toggle('active', active);
      // the first group that will be printed must not get a page break before it (that prints an empty first page)
      g.classList.toggle('pfirst', state.printAll ? k === 0 : active);
    });
    document.body.toggleAttribute('data-all', !!state.printAll);  // persistent: printing never depends on toggling at print time
    $('empty').style.display = hasContent ? 'none' : '';
    // instrument cards: highlight the active one and show its page count
    const resByKey = new Map(results.map((x) => [x.book.key, x]));
    const own = new Set();
    for (const card of $('insts').children) {
      const i = song.instruments.find((x) => x.id === +card.dataset.id);
      const k = instKey(i); own.add(k);
      card.classList.toggle('active', k === state.activeKey);
      const rr = resByKey.get(k);
      card.querySelector('[data-pages]').textContent = rr && rr.r.pages ? `${rr.r.pages} p` : '';
    }
    // setlist: booklets for instrument names this song doesn't have (other songs do) get a small selectable card
    $('ghosts').innerHTML = results.filter((x) => !own.has(x.book.key)).map(({ book, r }) =>
      `<div class="card ghost${book.key === state.activeKey ? ' active' : ''}" data-key="${esc(book.key)}"><div class="head"><b class="nm">${esc(book.name)}</b>` +
      `<span class="cpg">${r.pages ? r.pages + ' p' : ''}</span></div><div class="ro">Not in this song</div></div>`).join('');

    // info about the active booklet
    const hasTab = (info) => info.s.sections.some((sec) => sec.units.some((u) => u.some((r) => r.kind === 'tab')));
    if (act && act.r.pages) {
      const shifted = act.items.some((it) => hasTab(it.info) && it.inst.chords && it.info.res.get(it.inst.id).shift);
      const warn = shifted ? ' · tab frets not transposed' : '';
      const pg = `${act.r.pages} page${act.r.pages === 1 ? '' : 's'}`;
      const out = act.r.mode === 'booklet'
        ? `booklet, ${act.r.sheets} sheet${act.r.sheets === 1 ? '' : 's'}`
        : act.r.mode === 'a4' ? 'A4 portrait' : act.r.mode === 'a4-2col' ? 'A4 portrait, 2 columns' : 'side by side';
      $('info').textContent = `${pg} · ${out} · ${act.r.size.toFixed(1)}pt${warn}`;
    }
    const printed = state.printAll ? results : act ? [act] : [];
    $('printhint').innerHTML = `Print on A4 <b>${isPortrait() ? 'portrait' : 'landscape'}</b>, scale 100%, no margins, no headers or footers.` +
      (printed.some((x) => x.r.mode === 'booklet') ? ' Booklets: <b>duplex, flip on the short edge</b>, then fold.' : '');
    // songs whose link does not fit a QR code
    const noQr = [...new Set(printed.flatMap((x) => x.items).filter((it) => {
      const c = qrDigits.get(it.info.song.id);
      return state.qr && c && c.digits && !qrOf(it.info.song, it.inst);
    }).map((it) => it.info.meta.title))];
    $('qrnote').textContent = noQr.length ? `Too long for a QR code: ${noQr.join(', ')}.` : 'Scan it to open the song on a phone, or to edit and reprint it.';
    $('foldnote').hidden = !(act && act.r.pages && act.r.mode === 'booklet' && state.view === 'sheets');
    lastResult = results.map(({ book, items, r }) => ({
      key: book.key, name: book.name, songs: items.map((it) => it.info.meta.title),
      pages: r.pages, sheets: r.sheets, sides: r.sides, mode: r.mode, fontPt: +r.size.toFixed(2), ranges: r.ranges,
    }));
    const bySong = new Map();
    if (act) act.items.forEach((it, k) => bySong.set(it.si, act.r.ranges[k]));
    lastBySong = bySong;
    {
      // the song cards double as the table of contents: each song shows its pages in the active instrument's booklet
      $('songs').innerHTML = state.songs.map((sg, i) => {
        const t = infos[i].s.sections.length ? infos[i].meta.title : (sg.text.trim() ? 'Untitled' : 'Empty song');
        const rg = bySong.get(i);
        const pages = !act || !hasContent ? '' : rg
          ? `<span class="pgrange" title="Pages for ${esc(act.book.name)}">p.${rg.from}${rg.to > rg.from ? '–' + rg.to : ''}</span>`
          : `<span class="pgrange none" title="No ${esc(act.book.name)} in this song">–</span>`;
        const a = infos[i].s.sections.length ? infos[i].meta.artist : '';
        const ctl = i !== state.cur ? '' : `<span class="sb"><button type="button" data-act="up" title="Move left"${i === 0 ? ' disabled' : ''}>←</button>` +
          `<button type="button" data-act="down" title="Move right"${i === state.songs.length - 1 ? ' disabled' : ''}>→</button>` +
          `<button type="button" data-act="del" title="Remove song"${state.songs.length === 1 ? ' disabled' : ''}>×</button></span>`;
        return `<div class="song${i === state.cur ? ' sel' : ''}" data-i="${i}" title="${esc(t + (a ? ' — ' + a : ''))}"><span class="n">${i + 1}</span><span class="t">${esc(t)}</span>${pages}${ctl}</div>`;
      }).join('');
    }
    $('jamOpen').disabled = song.instruments.length < 2;
    $('jamOpen').title = song.instruments.length < 2 ? 'Needs two instruments' : 'Two instruments side by side';
    document.title = hasContent ? `${multi ? 'Setlist' : mine.meta.title}${state.printAll || !act ? '' : ' - ' + act.book.name}` : 'Bandsheet';
    // print view header: which booklet, and (several songs) jump to a song in it
    $('pvInst').innerHTML = results.map((x) => `<option value="${esc(x.book.key)}"${x.book.key === state.activeKey ? ' selected' : ''}>${esc(x.book.name)}</option>`).join('');
    $('pvInfo').textContent = $('info').textContent;
    $('pvSong').hidden = !multi;
    if (multi) $('pvSong').innerHTML = state.songs.map((sg, i) => {
      const rg = bySong.get(i);
      return `<option value="${i}">${esc(infos[i].s.sections.length ? infos[i].meta.title : 'Song ' + (i + 1))}${rg ? ` · p.${rg.from}${rg.to > rg.from ? '–' + rg.to : ''}` : ''}</option>`;
    }).join('');
    renderInline(hasContent, act);
    fitPreview();
    if (pendingScroll) { pendingScroll = false; jumpToSong(state.cur); }
  }

  function scrollToSide(side, readSide) {
    const read = state.view === 'read';
    const sh = $('sheets').querySelectorAll(`.grp.active ${read ? '.v-read' : '.v-print'} .sheet`)[read ? readSide : side];
    if (!sh) return;
    (sh.previousElementSibling || sh).scrollIntoView({ block: 'start' });
  }
  /** Scroll the preview to where song i starts in the active instrument's booklet. */
  function jumpToSong(i) { if ($('printview').hidden) return; const rg = lastBySong.get(i); if (rg) scrollToSide(rg.side, rg.readSide); }

  function fitPreview() {
    const avail = $('pmain').clientWidth - 24;   // minus its padding; 0 while the print view is closed
    if (avail <= 0) return;
    const w = (isPortrait() ? 595.28 : 841.89) * (96 / 72);
    $('sheets').style.zoom = Math.min(1, avail / w).toFixed(3);
  }
  window.addEventListener('resize', fitPreview);

  // Selecting an instrument = making its card the one that is previewed and printed. A card is selected by clicking it
  // anywhere (except its remove button), by focusing a field inside it (so Tab / keyboard use works too) or by editing it.
  function selectCard(card) {
    if (!card) return false;
    let key = card.dataset.key;                                   // ghost cards carry their key
    if (!key) { const i = cur().instruments.find((x) => x.id === +card.dataset.id); if (!i) return false; key = instKey(i); }
    if (key === state.activeKey) return false;
    state.activeKey = key;
    return true;
  }
  $('cardrow').addEventListener('click', (e) => {
    if (e.target.closest('[data-act]')) return;
    if (selectCard(e.target.closest('.card'))) render();
  });
  $('cardrow').addEventListener('focusin', (e) => {
    if (e.target.closest('[data-act]')) return;
    if (selectCard(e.target.closest('.card'))) render();
  });

  // Print just prints what the page already shows (active instrument, or all when the box is ticked).
  $('printOne').addEventListener('click', () => window.print());
  function openPrint() { $('printview').hidden = false; document.body.classList.add('printing'); fitPreview(); jumpToSong(state.cur); }
  function closePrint() { $('printview').hidden = true; document.body.classList.remove('printing'); }
  $('printOpen').addEventListener('click', openPrint);
  $('printClose').addEventListener('click', closePrint);
  $('pvInst').addEventListener('change', (e) => { state.activeKey = e.target.value; render(); });
  $('pvSong').addEventListener('change', (e) => jumpToSong(+e.target.value));
  $('printAll').addEventListener('change', (e) => { state.printAll = e.target.checked; update(); });

  // ── setlist: song list ──
  function loadInputs() {
    const song = cur();
    $('src').value = song.text; $('title').value = song.title; $('artist').value = song.artist;
    renderCards();
  }
  function selectSong(i) { state.cur = i; pendingScroll = true; loadInputs(); render(); }
  $('songs').addEventListener('click', (e) => {
    const row = e.target.closest('.song');
    if (!row) return;
    const i = +row.dataset.i;
    const act = e.target.closest('button[data-act]');
    if (!act) { if (i !== state.cur) selectSong(i); return; }
    const a = act.dataset.act;
    const keep = cur();
    if (a === 'up' || a === 'down') {
      const j = a === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= state.songs.length) return;
      [state.songs[i], state.songs[j]] = [state.songs[j], state.songs[i]];
      state.cur = state.songs.indexOf(keep);
      render();
    } else if (a === 'del') {
      if (state.songs.length === 1) return;
      const sg = state.songs[i];
      if (sg.text.trim() && !confirm(`Remove "${infoOf(sg).meta.title}" from the setlist?`)) return;
      state.songs.splice(i, 1);
      state.cur = sg === keep ? Math.min(i, state.songs.length - 1) : state.songs.indexOf(keep);
      pendingScroll = true;
      loadInputs(); render();
    }
  });
  $('addSong').addEventListener('click', () => {
    // a new song starts with the same instruments (tuning, capo, shape) as the current one, but its own tab
    const copy = cur().instruments.map((i) => Object.assign({}, i, { id: nextId++ }));
    const ns = newSong(copy);
    const at = cur().instruments.findIndex((i) => i.id === cur().ref);
    if (at >= 0) ns.ref = copy[at].id;                 // the reference carries over, with its shape and capo
    state.songs.splice(state.cur + 1, 0, ns);
    state.cur += 1;
    loadInputs(); render();
    $('src').focus();
  });

  $('view').addEventListener('change', (e) => { state.view = e.target.value; render(); });

  // ── export / import the complete config (to share a reproducible bug report) ──
  function downloadConfig() {
    const payload = {
      app: 'bandsheet', format: 1, exportedAt: new Date().toISOString(),
      env: { userAgent: navigator.userAgent, language: navigator.language, viewport: [innerWidth, innerHeight],
             devicePixelRatio: window.devicePixelRatio, colorScheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' },
      state: JSON.parse(JSON.stringify(state)),   // everything: mode, songs (tabs, key/capo, instruments), options, view
      result: lastResult,                          // what the app computed from it (pages, sheets, mode, per-song page ranges)
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `bandsheet-config-${payload.exportedAt.slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function syncOptions() {
    $('layout').value = state.layout; $('printAll').checked = !!state.printAll;
    for (const k of ['collapse', 'notes', 'qr', 'split']) $(k).checked = state[k];
    for (const k of ['maxFont', 'minFont']) $(k).value = state[k];
  }
  $('exportCfg').addEventListener('click', downloadConfig);
  // "Report a bug" opens the issue form on GitHub and downloads the config to attach to it (a static page can't upload it for you)
  $('reportBug').addEventListener('click', downloadConfig);
  $('importCfg').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const o = JSON.parse(await file.text());
      if (!applyState(o && o.state ? o.state : o)) throw new Error('no songs/instruments found');
    } catch (err) { alert('Could not import: this is not a Bandsheet config (' + err.message + ').'); return; }
    pcache.clear(); pendingScroll = false;
    syncOptions(); loadInputs(); render();
  });

  // ── tab + options wiring (edits the current song) ──
  $('src').addEventListener('input', (e) => { cur().text = e.target.value; update(); });
  $('title').addEventListener('input', (e) => { cur().title = e.target.value; update(); });
  $('artist').addEventListener('input', (e) => { cur().artist = e.target.value; update(); });
  $('baseShape').addEventListener('change', (e) => { cur().base.shape = e.target.value; update(); });
  $('baseKey').addEventListener('change', (e) => { cur().base.key = e.target.value; update(); });
  $('baseCapo').addEventListener('input', (e) => { cur().base.capo = Math.max(0, Math.min(12, parseInt(e.target.value, 10) || 0)); update(); });
  const bind = (id, key, conv) => $(id).addEventListener('input', (e) => { state[key] = conv ? conv(e.target) : e.target.value; update(); });
  bind('collapse', 'collapse', (el) => el.checked);
  bind('notes', 'notes', (el) => el.checked);
  bind('qr', 'qr', (el) => el.checked);
  bind('split', 'split', (el) => el.checked);
  bind('layout', 'layout');
  bind('maxFont', 'maxFont', (el) => Math.max(6, Math.min(14, parseFloat(el.value) || 9.5)));
  bind('minFont', 'minFont', (el) => Math.max(5, Math.min(14, parseFloat(el.value) || 7.5)));
  $('example').addEventListener('click', () => { cur().text = EXAMPLE; $('src').value = EXAMPLE; update(); });
  $('clear').addEventListener('click', () => { cur().text = ''; $('src').value = ''; update(); });
  $('addInst').addEventListener('click', () => {
    const song = cur();
    const inst = newGuitar(freshInstrumentName());
    song.instruments.push(inst);
    state.activeKey = instKey(inst);                 // the new instrument is the one you will want to set up
    openId = inst.id;
    renderCards(); update();
    const nm = $('insts').querySelector(`.card[data-id="${inst.id}"] .nm`);
    if (nm) { nm.focus(); nm.select(); }
  });
  // ── large editor: big text area, per-line "how it is read" gutter, cleanup tools, live preview ──
  const ed = { open: false, inst: null, timer: null };
  const KIND_TAG = { header: 'H', chords: 'C', lyric: 'L', tab: 'T', meta: 'M', blank: '·' };

  function editorGutter() {
    const ta = $('etext');
    const kinds = T.lineKinds(ta.value);
    $('egut').innerHTML = kinds.map((k, i) =>
      `<div class="k-${k.kind}${k.odd ? ' odd' : ''}" title="${k.odd ? 'contains invisible characters; ' : ''}read as ${k.kind}">${k.odd ? '⚠' : ''}${i + 1} <b>${KIND_TAG[k.kind]}</b></div>`).join('');
    $('egut').scrollTop = ta.scrollTop;
    const odd = T.countOdd(ta.value);
    $('toolOdd').classList.toggle('warn', odd > 0);
    const counts = kinds.reduce((a, k) => { a[k.kind] = (a[k.kind] || 0) + 1; return a; }, {});
    $('estatus').textContent = (odd ? `⚠ ${odd} invisible character${odd === 1 ? '' : 's'} · ` : '') +
      `${kinds.length} lines · ${counts.header || 0} headers · ${counts.chords || 0} chord lines · ${counts.lyric || 0} lyric lines`;
    $('estatus').dataset.base = $('estatus').textContent;
  }
  function editorPreview() {
    $('ebody').classList.toggle('nopreview', !state.editorPreview);
    $('ePrevOn').checked = state.editorPreview;
    $('ePrevInst').style.display = state.editorPreview ? '' : 'none';
    if (!state.editorPreview) return;
    const song = cur();
    if (!song.instruments.some((i) => i.id === ed.inst)) ed.inst = (song.instruments.find((i) => i.chords) || song.instruments[0]).id;
    $('ePrevInst').innerHTML = song.instruments.map((i) => `<option value="${i.id}"${i.id === ed.inst ? ' selected' : ''}>${esc(i.name.trim() || 'instrument')}</option>`).join('');
    const info = infoOf(song);
    const inst = song.instruments.find((i) => i.id === ed.inst);
    if (!info.s.sections.length) { $('eprev').innerHTML = '<div class="evinfo">Nothing to preview yet.</div>'; return; }
    const r = T.renderBook([partOf(info, inst)], { maxSize: state.maxFont, minSize: state.minFont, layout: 'flat', split: state.split });
    const w = $('eprev').clientWidth - 20;
    $('eprev').innerHTML = `<div class="evinfo">${plural(r.pages, 'page')}</div>` +
      `<div id="eprevin" style="zoom:${Math.min(1, w / (841.89 * 96 / 72)).toFixed(3)}">${r.html}</div>`;
  }
  function editorInput() {
    const song = cur();
    song.text = $('etext').value;
    $('src').value = song.text;
    editorGutter();
    clearTimeout(ed.timer); ed.timer = setTimeout(editorPreview, 150);
    update();
  }
  /** Replace the whole editor text, keeping the browser's native undo (Ctrl/Cmd+Z) working. */
  function setEditorText(text) {
    const ta = $('etext');
    const top = ta.scrollTop;
    ta.focus(); ta.select();
    let done = false;
    try { done = document.execCommand('insertText', false, text); } catch (e) { done = false; }
    if (!done || ta.value !== text) { ta.value = text; ta.dispatchEvent(new Event('input', { bubbles: true })); }
    ta.scrollTop = top; $('egut').scrollTop = top;
  }
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function runTool(name) {
    const before = $('etext').value;
    let after = before, msg = '';
    if (name === 'odd') {
      const n = T.countOdd(before); after = T.stripInvisible(before);
      msg = n ? `Cleaned ${plural(n, 'invisible/odd character')}.` : 'No invisible characters found.';
    } else if (name === 'trim') {
      let n = 0;
      after = before.split('\n').map((l) => { const t = l.replace(/\s+$/, ''); if (t !== l) n++; return t; }).join('\n');
      msg = n ? `Trimmed the end of ${plural(n, 'line')}.` : 'No trailing spaces.';
    } else if (name === 'blank') {
      after = before.split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').replace(/\n+$/, '') + '\n';
      const n = before.split('\n').length - after.split('\n').length;
      msg = n > 0 ? `Removed ${plural(n, 'blank line')}.` : 'No extra blank lines.';
    } else if (name === 'dedent') {
      const lines = before.split('\n');
      const lead = (l) => l.match(/^ */)[0].length;
      const m = Math.min(...lines.filter((l) => l.trim()).map(lead), Infinity);
      if (m > 0 && m !== Infinity) { after = lines.map((l) => l.slice(Math.min(m, lead(l)))).join('\n'); msg = `Removed an indent of ${plural(m, 'space')}.`; }
      else msg = 'No common indent.';
    }
    if (after !== before) setEditorText(after);
    $('estatus').textContent = msg;   // shown until the next edit refreshes the status line
  }
  function openEditor() {
    ed.open = true;
    const song = cur();
    $('etitle').textContent = `Edit tab: ${infoOf(song).meta.title}`;
    $('etext').value = song.text;
    $('editor').hidden = false; document.body.classList.add('editing');
    editorGutter(); editorPreview();
    $('etext').scrollTop = 0; $('etext').focus();
    $('etext').setSelectionRange(0, 0);
  }
  function closeEditor() {
    ed.open = false;
    $('editor').hidden = true; document.body.classList.remove('editing');
    $('src').value = cur().text;
    render();
  }
  $('expandEdit').addEventListener('click', openEditor);
  $('editorClose').addEventListener('click', closeEditor);
  $('etext').addEventListener('input', editorInput);
  $('etext').addEventListener('scroll', () => { $('egut').scrollTop = $('etext').scrollTop; }, { passive: true });
  $('editor').addEventListener('click', (e) => { const b = e.target.closest('button[data-tool]'); if (b) runTool(b.dataset.tool); });
  $('ePrevOn').addEventListener('change', (e) => { state.editorPreview = e.target.checked; save(); editorPreview(); });
  $('ePrevInst').addEventListener('change', (e) => { ed.inst = +e.target.value; editorPreview(); });
  window.addEventListener('resize', () => { if (ed.open) editorPreview(); });

  // ── jam mode: two instruments, one scroll ──
  const jam = { A: $('jsA'), B: $('jsB'), lock: null };

  function jamPick() {
    const ids = cur().instruments.map((i) => i.id);
    if (!ids.includes(state.jamA)) state.jamA = ids[0];
    if (!ids.includes(state.jamB) || state.jamB === state.jamA) state.jamB = ids.find((x) => x !== state.jamA);
  }
  /** How many characters of the pane's monospace text fit across it (0 while the pane is not visible). */
  function paneCols(el) {
    if (!el.clientWidth) return 0;
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
    probe.textContent = 'M'.repeat(40);
    el.appendChild(probe);
    const cw = probe.getBoundingClientRect().width / 40;
    el.removeChild(probe);
    const cs = getComputedStyle(el);
    const avail = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    return cw > 0 ? Math.max(10, Math.floor(avail / cw)) : 0;
  }
  function renderJam(keep) {
    if (reading) return renderReader(keep);
    jamPick();
    const { s, base, res } = setup();
    const opts = cur().instruments.map((i) => [i.id, i.name.trim() || 'instrument']);
    for (const [sel, cur] of [['jamA', state.jamA], ['jamB', state.jamB]])
      $(sel).innerHTML = opts.map(([id, n]) => `<option value="${id}"${id === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
    for (const [k, id] of [['A', state.jamA], ['B', state.jamB]]) {
      const inst = cur().instruments.find((i) => i.id === id);
      const r0 = res.get(inst.id);
      const secs = T.applyInstrument(s, inst, r0.shift, state.collapse);
      $('jt' + k).innerHTML = `<button type="button" class="jlink small" data-k="${k}" title="Copy a link that opens this instrument">Copy link</button><b>${esc(inst.name.trim() || 'instrument')}</b><div>${esc(T.describe(inst, r0, base))}</div>`;
      const at = keep ? jamPos(jam[k]) : null;
      $('jam').style.setProperty('--jf', state.jamFont + 'px');
      jam[k].innerHTML = T.jamHtml(secs, paneCols(jam[k]));
      jam[k].scrollTop = 0;
      if (at) jamSetPos(jam[k], at);
    }
    $('jam').style.setProperty('--jf', state.jamFont + 'px');
  }
  function jamPos(el) {
    const secs = [...el.querySelectorAll('.jsec')];
    if (!secs.length) return null;
    const y = el.scrollTop;
    let cur = secs[0];
    for (const sec of secs) { if (sec.offsetTop <= y + 1) cur = sec; else break; }
    return { idx: +cur.dataset.src, f: Math.max(0, Math.min(1, (y - cur.offsetTop) / Math.max(1, cur.offsetHeight))),
             atTop: y <= 1, atEnd: y + el.clientHeight >= el.scrollHeight - 2 };
  }
  function jamSetPos(el, p) {
    const secs = [...el.querySelectorAll('.jsec')];
    let tgt = null;
    for (const sec of secs) { if (+sec.dataset.src <= p.idx) tgt = sec; else break; }
    let y = 0;
    if (p.atTop) y = 0;
    else if (p.atEnd) y = el.scrollHeight;
    else if (tgt) y = tgt.offsetTop + (+tgt.dataset.src === p.idx ? p.f * tgt.offsetHeight : tgt.offsetHeight);
    const before = el.scrollTop;
    el.scrollTop = y;
    return el.scrollTop !== before;
  }
  for (const [me, other] of [['A', 'B'], ['B', 'A']]) {
    jam[me].addEventListener('scroll', () => {
      if (jam.lock === me) { jam.lock = null; return; } // this scroll was caused by syncing, don't echo it
      const p = jamPos(jam[me]);
      if (p && jamSetPos(jam[other], p)) jam.lock = other;
    }, { passive: true });
  }
  function openJam() { $('jam').hidden = false; document.body.classList.add('jamming'); renderJam(); }
  function closeJam() {
    $('jam').hidden = true; $('jam').classList.remove('reader'); document.body.classList.remove('jamming');
    if (reading) { reading = false; setHash({}); }
  }

  // ── reader: ONE instrument, full width (what a share link opens; made for phones) ──
  let reading = false;
  const norm = (n) => (n || '').trim().toLowerCase() || 'instrument';
  function renderReader(keep) {
    const song = cur();
    if (!song.instruments.some((i) => i.id === state.jamA)) state.jamA = song.instruments[0].id;
    const inst = song.instruments.find((i) => i.id === state.jamA);
    const { s, base, res } = setup();
    const r0 = res.get(inst.id);
    $('rdSong').hidden = state.songs.length < 2;
    $('rdSong').innerHTML = state.songs.map((sg, n) => `<option value="${n}"${n === state.cur ? ' selected' : ''}>${esc(sg.title.trim() || parsedOf(sg).title || 'Song ' + (n + 1))}</option>`).join('');
    $('jamA').innerHTML = song.instruments.map((i) => `<option value="${i.id}"${i.id === inst.id ? ' selected' : ''}>${esc(i.name.trim() || 'instrument')}</option>`).join('');
    $('jtA').innerHTML = `<button type="button" class="jlink small" data-k="A" title="Copy a link that opens this instrument">Copy link</button><b>${esc(song.title.trim() || s.title || 'Untitled')}</b> · ${esc(inst.name.trim() || 'instrument')}<div>${esc(T.describe(inst, r0, base))}</div>`;
    $('jam').style.setProperty('--jf', state.jamFont + 'px');
    const at = keep ? jamPos(jam.A) : null;
    jam.A.innerHTML = `<div class="jtitle jtitle-in">${$('jtA').innerHTML}</div>` + T.jamHtml(T.applyInstrument(s, inst, r0.shift, state.collapse), paneCols(jam.A));
    jam.A.scrollTop = 0;
    if (at) jamSetPos(jam.A, at);
    setHash({ v: 'read', n: state.cur, i: inst.name.trim() });
  }
  // ── the centre: the selected instrument as a live reader (same view as jam mode, one pane) ──
  let inlineKey = null;
  function renderInline(hasContent, act) {
    $('stage').hidden = !hasContent;
    $('bar').style.display = hasContent ? '' : 'none';
    const song = cur();
    const inst = song.instruments.find((i) => instKey(i) === state.activeKey);
    $('ipFull').disabled = !inst;
    if (!hasContent) return;
    const sc = $('ipScroll');
    if (!inst) {
      $('ipTitle').innerHTML = `<b>${esc(act ? act.book.name : '')}</b><div>Not in this song</div>`;
      sc.innerHTML = ''; inlineKey = null;
      return;
    }
    const { s, base, res } = setup();
    const r0 = res.get(inst.id);
    const key = song.id + ':' + inst.id, top = inlineKey === key ? sc.scrollTop : 0;   // keep the place while the tab is being edited
    $('ipTitle').innerHTML = `<b>${esc(song.title.trim() || s.title || 'Untitled')}</b> · ${esc(inst.name.trim() || 'instrument')}<div>${esc(T.describe(inst, r0, base))}</div>`;
    $('stage').style.setProperty('--jf', state.jamFont + 'px');
    sc.innerHTML = T.jamHtml(T.applyInstrument(s, inst, r0.shift, state.collapse), paneCols(sc));
    sc.scrollTop = top; inlineKey = key;
  }
  $('ipFull').addEventListener('click', () => {
    const inst = cur().instruments.find((i) => instKey(i) === state.activeKey);
    if (inst) openReader(state.cur, inst.name.trim());
  });
  const inlineFont = (d) => { state.jamFont = Math.max(10, Math.min(40, state.jamFont + d)); save(); render(); };
  $('ipMinus').addEventListener('click', () => inlineFont(-1));
  $('ipPlus').addEventListener('click', () => inlineFont(1));
  // the fixed bottom bar must not cover the page: reserve its height
  const reserveBar = () => document.documentElement.style.setProperty('--bb', $('dock').offsetHeight + 'px');
  new ResizeObserver(reserveBar).observe($('dock'));
  window.addEventListener('resize', placePopover);
  // a new width (rotating a phone, resizing the window) means new line breaks
  let rwTimer;
  window.addEventListener('resize', () => { clearTimeout(rwTimer); rwTimer = setTimeout(() => { if (!$('jam').hidden) renderJam(true); else render(); }, 120); });

  function openReader(n, name) {
    state.cur = Math.max(0, Math.min(state.songs.length - 1, n || 0));
    const song = cur();
    state.jamA = (song.instruments.find((i) => norm(i.name) === norm(name)) || song.instruments[0]).id;
    loadInputs(); render();
    reading = true; $('jam').classList.add('reader'); openJam();
  }
  /** Keep the address bar in step with the view (without the big #s= payload: the state lives in localStorage by then). */
  function setHash(h) { try { history.replaceState(null, '', location.pathname + location.search + (h.v ? '#' + T.buildHash(h) : '')); } catch (e) { /* ignore */ } }
  $('rdSong').addEventListener('change', (e) => {
    const name = (cur().instruments.find((i) => i.id === state.jamA) || {}).name;
    state.cur = +e.target.value; const song = cur();
    state.jamA = (song.instruments.find((i) => norm(i.name) === norm(name)) || song.instruments[0]).id;
    loadInputs(); render(); save(); renderJam();
  });

  // ── share links: everything in the URL hash (static site, nothing uploaded) ──
  async function copyLink(btn, view) {
    const label = btn.textContent;
    const flash = (t) => { btn.textContent = t; setTimeout(() => { btn.textContent = label; }, 2200); };
    const hash = T.buildHash(Object.assign({ s: await T.encodeShare(T.shareSnapshot(state)) }, view || {}));
    const url = location.href.split('#')[0] + '#' + hash;
    const kb = Math.round(url.length / 1024);
    try { await navigator.clipboard.writeText(url); flash(kb >= 8 ? `Copied (long link: ${kb} KB)` : 'Copied ✓'); }
    catch (e) { window.prompt('Copy this link:', url); }
  }
  $('shareLink').addEventListener('click', (e) => copyLink(e.currentTarget));
  $('jam').addEventListener('click', (e) => {
    const b = e.target.closest('.jlink');
    if (!b) return;
    const inst = cur().instruments.find((i) => i.id === (b.dataset.k === 'A' ? state.jamA : state.jamB));
    if (inst) copyLink(b, { v: 'read', n: state.cur, i: inst.name.trim() });
  });
  $('jamOpen').addEventListener('click', openJam);
  $('jamClose').addEventListener('click', closeJam);
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!$('editor').hidden) closeEditor(); else if (!$('jam').hidden) closeJam(); else if (!$('printview').hidden) closePrint(); });
  $('jamA').addEventListener('change', (e) => { state.jamA = +e.target.value; if (state.jamB === state.jamA) state.jamB = null; save(); renderJam(); });
  $('jamB').addEventListener('change', (e) => { state.jamB = +e.target.value; if (state.jamA === state.jamB) state.jamA = null; save(); renderJam(); });
  const jamFont = (d) => { state.jamFont = Math.max(10, Math.min(40, state.jamFont + d)); save(); renderJam(true); };   // re-wraps to the new size
  $('jamMinus').addEventListener('click', () => jamFont(-1));
  $('jamPlus').addEventListener('click', () => jamFont(1));

  // ── init ──
  load();
  const hasWork = () => state.songs.some((sg) => sg.text.trim() && sg.text.trim() !== EXAMPLE.trim());
  async function openSharedLink(h) {
    try {
      const snap = await T.decodeShare(h.s);
      const same = hasWork() && JSON.stringify(snap.songs.map((x) => x.text)) === JSON.stringify(state.songs.map((x) => x.text));
      if (hasWork() && !same && !confirm('Open this link? It replaces the songs saved in this browser.')) return false;
      if (!applyState(snap)) throw new Error('no songs found');
      save();
      return true;
    } catch (err) { alert('This link could not be opened (' + err.message + ').'); return false; }
  }
  /** A printed QR code: one song. It joins the setlist (nothing saved is replaced); a song that is already there is just opened. */
  async function openSongLink(h) {
    try {
      const snap = await T.decodeSong(h.q);
      const sg = snap.songs[0], key = T.songKey(sg);
      const at = state.songs.findIndex((x) => T.songKey(x) === key);
      if (at >= 0) state.cur = at;
      else if (!hasWork()) { if (!applyState(snap)) throw new Error('no songs found'); }
      else {
        const ns = newSong(sg.instruments.map((i) => Object.assign({}, i, { id: nextId++ })));
        Object.assign(ns, { text: sg.text, title: sg.title, artist: sg.artist, base: sg.base });
        if (sg.ref) ns.ref = ns.instruments[sg.ref - 1].id;
        state.songs.push(ns);
        state.cur = state.songs.length - 1;
      }
      const inst = cur().instruments.find((i) => norm(i.name) === norm(h.i)) || cur().instruments[0];
      state.activeKey = instKey(inst);
      save();
      return true;
    } catch (err) { alert('This link could not be opened (' + err.message + ').'); return false; }
  }
  (async () => {
    const h = T.parseHash(location.hash);
    let ok = true;
    if (h.q) { ok = await openSongLink(h); if (!ok) setHash({}); }
    else if (h.s) { ok = await openSharedLink(h); if (!ok) setHash({}); }
    syncOptions(); loadInputs(); render();
    // on a phone the full-screen reader is the default (that is what you open a link for); "Back" reaches the editor
    const phone = matchMedia('(pointer: coarse) and (max-width: 820px)').matches;
    if (ok && (h.v === 'read' || h.q)) openReader(h.q ? state.cur : h.n, h.i);
    else if (ok && phone && state.songs.some((sg) => sg.text.trim())) {
      const inst = cur().instruments.find((i) => instKey(i) === state.activeKey) || cur().instruments[0];
      openReader(state.cur, inst.name.trim());
    } else if (h.s) setHash({});
  })();
})();

import {
  parseMarkdown,
  parseValuesMarkdown,
  filterItems,
  collectTags,
  drawFromDeck,
  tokenizeInline,
} from './parser.js';

const DB_NAME = 'hppy-db';
const STORE = 'state';
const KEY = 'current';
const VALUES_KEY_DB = 'values';

const $ = (id) => document.getElementById(id);
const els = {
  who: $('who'),
  reload: $('reload'),
  openSource: $('open-source'),
  pullHint: $('pull-hint'),
  empty: $('empty'),
  app: $('app'),
  pickStack: $('pick-stack'),
  pickBack: $('pick-back'),
  backKicker: $('back-kicker'),
  backText: $('back-text'),
  backMeta: $('back-meta'),
  pickKicker: $('pick-kicker'),
  deckHint: $('deck-hint'),
  pickText: $('pick-text'),
  pickMeta: $('pick-meta'),
  spin: $('spin'),
  roulette: $('roulette'),
  filters: $('filters'),
  tags: $('tags'),
  clearTags: $('clear-tags'),
  list: $('list'),
  sad: $('sad'),
  valuesView: $('values-view'),
  valuesEmpty: $('values-empty'),
  valuesGrid: $('values-grid'),
  fileInput: $('file-input'),
  dialog: $('source-dialog'),
  sourceStatus: $('source-status'),
  valuesStatus: $('values-status'),
  reloadDialog: $('reload-dialog'),
  clearData: $('clear-data'),
  clearValues: $('clear-values'),
  toast: $('toast'),
};

const state = {
  text: '',
  filename: '',
  updatedAt: null,
  handle: null,
  people: [],
  items: [],
  sadItems: [],
  ideas: [],
  valuesText: '',
  valuesFilename: '',
  valuesUpdatedAt: null,
  valuesHandle: null,
  values: [],
  person: '',
  selectedTags: new Set(),
  currentPick: null,
  nextPick: null,
  deckQueues: new Map(),
  kickerIndex: 0,
};

let fileInputTarget = 'main';

let toastTimer;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbGet(key = KEY) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function dbSet(value, key = KEY) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbClear(key = KEY) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function notify(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2600);
}

async function loadText(text, { filename = 'list.md', handle = null, persist = true } = {}) {
  const parsed = parseMarkdown(text);
  state.text = text;
  state.filename = filename;
  state.updatedAt = Date.now();
  state.handle = handle;
  state.people = parsed.people;
  state.items = parsed.items;
  state.sadItems = parsed.sadItems;
  state.ideas = parsed.ideas;
  if (state.person === IDEAS_KEY && !state.ideas.length) {
    state.person = defaultTab();
  } else if (
    state.person !== IDEAS_KEY &&
    state.person !== VALUES_TAB &&
    !state.people.includes(state.person)
  ) {
    state.person = defaultTab();
  }
  state.currentPick = null;
  state.nextPick = null;
  state.deckQueues.clear();
  if (persist) {
    await dbSet({ text, filename, updatedAt: state.updatedAt, handle }, KEY);
  }
  render();
}

async function loadValuesText(text, { filename = 'values.md', handle = null, persist = true } = {}) {
  state.valuesText = text;
  state.valuesFilename = filename;
  state.valuesUpdatedAt = Date.now();
  state.valuesHandle = handle;
  state.values = parseValuesMarkdown(text);
  if (persist) {
    await dbSet({ text, filename, updatedAt: state.valuesUpdatedAt, handle }, VALUES_KEY_DB);
  }
  render();
}

async function readHandle(handle, { target = 'main', request = false, silentUnchanged = false } = {}) {
  if (!handle) return false;
  try {
    let perm = await handle.queryPermission({ mode: 'read' });
    if (perm !== 'granted' && request) {
      perm = await handle.requestPermission({ mode: 'read' });
    }
    if ((target === 'values') === isValuesView()) {
      els.reload.dataset.needsPermission = String(perm !== 'granted');
    }
    if (perm !== 'granted') return false;

    const file = await handle.getFile();
    const text = await file.text();
    if (target === 'values') {
      const changed = text !== state.valuesText || file.name !== state.valuesFilename;
      if (changed || !state.values.length) {
        await loadValuesText(text, { filename: file.name, handle });
        notify(`Updated values from ${file.name}`);
      } else if (!silentUnchanged) {
        notify('Values already up to date');
      }
      return true;
    }

    const changed = text !== state.text || file.name !== state.filename;
    if (changed || !state.items.length) {
      await loadText(text, { filename: file.name, handle });
      notify(`Updated from ${file.name}`);
    } else if (!silentUnchanged) {
      notify('Already up to date');
    }
    return true;
  } catch {
    els.reload.dataset.needsPermission = 'true';
    if (!silentUnchanged) notify('Could not read file — choose it again');
    return false;
  }
}

async function chooseFile(target = 'main') {
  if ('showOpenFilePicker' in window) {
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: [{ description: 'Markdown or text', accept: { 'text/markdown': ['.md'], 'text/plain': ['.txt'] } }],
      });
      await readHandle(handle, { target, request: true });
      if (target === 'values') {
        state.person = VALUES_TAB;
        render();
      }
      els.dialog.close();
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  fileInputTarget = target;
  els.fileInput.value = '';
  els.fileInput.click();
}

async function loadSample() {
  const res = await fetch('./sample.md', { cache: 'no-cache' });
  const text = await res.text();
  await loadText(text, { filename: 'sample.md', handle: null });
  els.dialog.close();
  notify('Loaded sample list');
}

async function loadSampleValues() {
  const res = await fetch('./sample-values.md', { cache: 'no-cache' });
  const text = await res.text();
  await loadValuesText(text, { filename: 'sample-values.md', handle: null });
  state.person = VALUES_TAB;
  render();
  els.dialog.close();
  notify('Loaded sample values');
}

function toggleTag(tag) {
  if (state.selectedTags.has(tag)) state.selectedTags.delete(tag);
  else state.selectedTags.add(tag);
  render();
}

const IDEAS_KEY = '__ideas__';
const VALUES_TAB = '__values__';
const isIdeasView = () => state.person === IDEAS_KEY;
const isValuesView = () => state.person === VALUES_TAB;
const defaultTab = () => state.people[0] || (state.ideas.length ? IDEAS_KEY : VALUES_TAB);

const KICKERS = ['How about…', 'Little boost', 'Try this', 'Why not', 'Good one', 'Right now?'];
const TAG_EMOJI = [
  [['music', 'dance', 'song', 'album'], '🎶'],
  [['food', 'eat', 'bake', 'pastry', 'cook', 'recipe'], '🍜'],
  [['coffee', 'tea'], '☕'],
  [['create', 'art', 'craft', 'photo', 'project'], '🎨'],
  [['outdoors', 'nature', 'walk', 'trail', 'woods', 'park', 'river'], '🌳'],
  [['play', 'game', 'fort', 'playground', 'fun'], '🎈'],
  [['city', 'museum', 'concert'], '🏙️'],
  [['social', 'friends', 'party'], '💙'],
  [['mind', 'mental', 'reflect'], '🧠'],
  [['solo'], '🌚'],
  [['body', 'sport', 'sports', 'yoga', 'swim'], '🫧'],
  [['evening', 'night', 'sunset'], '🌙'],
  [['cozy', 'bath', 'candles', 'quiet', 'read', 'book', 'calm'], '🕯️'],
  [['energy', 'run', 'move'], '⚡'],
  [['weekend', 'trip', 'sun'], '☀️'],
  [['home', 'indoors'], '🏡'],
];

function emojiFor(item) {
  if (!item?.tags?.length) return '';
  for (const [keys, emoji] of TAG_EMOJI) {
    if (item.tags.some((t) => keys.includes(t))) return emoji;
  }
  return '✦';
}

function kickerText(item, idx) {
  const label = KICKERS[idx % KICKERS.length];
  const icon = emojiFor(item);
  return icon ? `${icon} ${label}` : label;
}

function buildInlineNodes(tokens, { interactive = true } = {}) {
  return tokens.map((tok) => {
    if (tok.type === 'text') return document.createTextNode(tok.value);
    if (tok.type === 'code') {
      const code = document.createElement('code');
      code.textContent = tok.value;
      return code;
    }
    if (tok.type === 'link') {
      const el = document.createElement(interactive ? 'a' : 'span');
      el.className = 'item-link';
      el.append(...buildInlineNodes(tokenizeInline(tok.label), { interactive: false }));
      if (interactive) {
        el.href = tok.href;
        el.target = '_blank';
        el.rel = 'noopener noreferrer';
      }
      const arrow = document.createElement('span');
      arrow.className = 'link-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      el.append(arrow);
      return el;
    }
    const el = document.createElement(tok.type);
    el.append(...buildInlineNodes(tok.children, { interactive }));
    return el;
  });
}

function renderRichText(container, text, { interactive = true } = {}) {
  container.replaceChildren(...buildInlineNodes(tokenizeInline(text), { interactive }));
}

function fillCard(kickerEl, textEl, metaEl, item, kickerIdx, { interactive = true } = {}) {
  if (!item) {
    kickerEl.textContent = isIdeasView() ? '' : 'Random pick';
    textEl.textContent = 'No matching ideas';
    metaEl.textContent = '';
    return;
  }
  if (isIdeasView()) {
    kickerEl.textContent = '';
    renderRichText(textEl, item.text, { interactive });
    metaEl.textContent = '';
    return;
  }
  kickerEl.textContent = kickerText(item, kickerIdx);
  renderRichText(textEl, item.text, { interactive });
  metaEl.textContent = [item.person, ...item.tags.map((t) => `#${t}`)].join(' · ');
}

function currentPool() {
  if (isIdeasView()) return filterItems(state.ideas, { person: 'all', tags: state.selectedTags });
  return filterItems(state.items, { person: state.person, tags: state.selectedTags });
}

function poolKey() {
  return `${state.person}|${[...state.selectedTags].toSorted().join(',')}`;
}

function drawNextFromPool(pool, avoid = null) {
  const key = poolKey();
  const res = drawFromDeck(pool, state.deckQueues.get(key) || [], avoid);
  state.deckQueues.set(key, res.queue);
  return res.item;
}

const isDeckDisabled = () => els.spin.getAttribute('aria-disabled') === 'true';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let isAnimating = false;
let flickDir = 1;

function dealNext(direction = flickDir) {
  if (isDeckDisabled() || isAnimating) return;
  const filtered = currentPool();
  if (filtered.length < 2) return;

  flickDir = -direction;
  navigator.vibrate?.(12);

  const commit = () => {
    state.currentPick =
      state.nextPick && filtered.includes(state.nextPick)
        ? state.nextPick
        : drawNextFromPool(filtered, state.currentPick);
    state.kickerIndex = (state.kickerIndex + 1) % KICKERS.length;
    state.nextPick = drawNextFromPool(filtered, state.currentPick);

    els.spin.classList.add('snap');
    els.spin.style.transform = '';
    els.spin.style.opacity = '';
    renderDeck();
    void els.spin.offsetWidth;
    els.spin.classList.remove('snap');

    els.pickBack.classList.add('snap');
    els.pickBack.style.transform = '';
    els.pickBack.style.opacity = '';
    void els.pickBack.offsetWidth;
    els.pickBack.classList.remove('snap');

    isAnimating = false;
  };

  if (reducedMotion()) {
    commit();
    return;
  }

  isAnimating = true;
  els.spin.classList.remove('dragging');
  els.spin.style.transform = `translateX(${direction * 115}%) rotate(${direction * 10}deg)`;
  els.spin.style.opacity = '0';
  els.pickBack.style.transform = 'none';
  els.pickBack.style.opacity = '1';
  setTimeout(commit, 195);
}

function renderDeck() {
  fillCard(els.pickKicker, els.pickText, els.pickMeta, state.currentPick, state.kickerIndex, { interactive: true });
  if (state.nextPick) {
    fillCard(els.backKicker, els.backText, els.backMeta, state.nextPick, state.kickerIndex + 1, { interactive: false });
  }
}

const NAMED_THEMES = { me: 'blue', partner: 'green', us: 'pink', kid: 'teal', kids: 'teal' };
const THEME_CYCLE = ['blue', 'green', 'pink', 'teal', 'sage', 'clay'];

function syncTheme() {
  if (!state.person) {
    delete document.documentElement.dataset.theme;
    return;
  }
  if (isValuesView()) {
    document.documentElement.dataset.theme = 'values';
    return;
  }
  if (isIdeasView()) {
    document.documentElement.dataset.theme = 'ideas';
    return;
  }
  const key = state.person.trim().toLowerCase();
  const idx = state.people.indexOf(state.person);
  document.documentElement.dataset.theme =
    NAMED_THEMES[key] || THEME_CYCLE[Math.max(idx, 0) % THEME_CYCLE.length];
}

function renderValues() {
  const hasValues = state.values.length > 0;
  els.valuesEmpty.hidden = hasValues;
  els.valuesGrid.hidden = !hasValues;
  if (!hasValues) {
    els.valuesGrid.replaceChildren();
    return;
  }

  const cards = state.values.map((section) => {
    const article = document.createElement('article');
    article.className = 'value-card';

    if (section.title) {
      const h2 = document.createElement('h2');
      renderRichText(h2, section.title, { interactive: false });
      article.append(h2);
    }

    for (const block of section.blocks) {
      if (block.type === 'p' || block.type === 'h3' || block.type === 'blockquote') {
        const el = document.createElement(block.type);
        renderRichText(el, block.text, { interactive: true });
        article.append(el);
      } else if (block.type === 'ul' || block.type === 'ol') {
        const list = document.createElement(block.type);
        for (const entry of block.items) {
          const li = document.createElement('li');
          renderRichText(li, entry, { interactive: true });
          list.append(li);
        }
        article.append(list);
      } else if (block.type === 'hr') {
        article.append(document.createElement('hr'));
      }
    }
    return article;
  });

  els.valuesGrid.replaceChildren(...cards);
}

function renderSad() {
  const visible = isIdeasView() || isValuesView()
    ? []
    : state.sadItems.filter((item) => item.person === state.person);

  els.sad.hidden = visible.length === 0;
  if (!visible.length) {
    els.sad.replaceChildren();
    return;
  }

  const p = document.createElement('p');
  const label = document.createElement('span');
  label.className = 'sad-label';
  label.textContent = 'Sad? Could be one of these: ';
  p.append(label);

  visible.forEach((item, i) => {
    if (i > 0) {
      const sep = document.createElement('span');
      sep.className = 'sad-sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = '•';
      p.append(sep);
    }
    const span = document.createElement('span');
    renderRichText(span, item.text, { interactive: true });
    p.append(span);
  });

  els.sad.replaceChildren(p);
}

function render() {
  syncTheme();
  const hasMain = state.items.length > 0 || state.sadItems.length > 0 || state.ideas.length > 0;
  const hasValues = state.values.length > 0;
  const hasAny = hasMain || hasValues;
  els.empty.hidden = hasAny;
  els.app.hidden = !hasAny;
  els.who.hidden = !hasAny;
  els.reload.hidden = !hasAny;
  els.reloadDialog.hidden = !state.handle;
  els.clearData.hidden = !hasMain;
  els.clearValues.hidden = !hasValues;

  const fmtTime = (ts) =>
    ts ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(ts) : '';

  const parts = [];
  if (state.items.length) parts.push(`${state.items.length} happy`);
  if (state.sadItems.length) parts.push(`${state.sadItems.length} sad`);
  if (state.ideas.length) parts.push(`${state.ideas.length} ideas`);
  const when = fmtTime(state.updatedAt);
  els.sourceStatus.textContent = hasMain
    ? `${state.filename} · ${parts.join(' · ')}${when ? ` · ${when}` : ''}`
    : 'No main file loaded yet.';

  const vWhen = fmtTime(state.valuesUpdatedAt);
  els.valuesStatus.textContent = hasValues
    ? `${state.valuesFilename} · ${state.values.length} ${state.values.length === 1 ? 'value' : 'values'}${vWhen ? ` · ${vWhen}` : ''}`
    : 'No values file loaded yet.';

  if (!hasAny) return;

  // Populate 1-tap person segmented bar (+ separated Ideas & Values pills)
  const makeWhoBtn = (val, label) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'who-btn';
    btn.textContent = label;
    btn.setAttribute('aria-pressed', String(val === state.person));
    btn.addEventListener('click', () => {
      if (state.person === val) return;
      state.person = val;
      render();
    });
    return btn;
  };

  const whoNodes = state.people.map((p) => makeWhoBtn(p, p));
  const extraNodes = [];
  if (state.ideas.length) extraNodes.push(makeWhoBtn(IDEAS_KEY, '✷ Ideas'));
  extraNodes.push(makeWhoBtn(VALUES_TAB, '⚭ Values'));
  if (whoNodes.length && extraNodes.length) {
    const sep = document.createElement('span');
    sep.className = 'who-sep';
    sep.setAttribute('aria-hidden', 'true');
    whoNodes.push(sep);
  }
  whoNodes.push(...extraNodes);
  els.who.replaceChildren(...whoNodes);
  els.who.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });

  if (isValuesView()) {
    els.filters.hidden = true;
    els.roulette.hidden = true;
    els.list.hidden = true;
    els.sad.hidden = true;
    els.valuesView.hidden = false;
    renderValues();
    return;
  }

  els.valuesView.hidden = true;
  els.roulette.hidden = false;
  els.list.hidden = false;

  // Scope available tags to currently selected view
  const availableTags = isIdeasView()
    ? collectTags(state.ideas, 'all')
    : collectTags(state.items, state.person);
  for (const tag of [...state.selectedTags]) {
    if (!availableTags.includes(tag)) state.selectedTags.delete(tag);
  }

  const tagButtons = availableTags.map((tag) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tag';
    btn.textContent = `#${tag}`;
    btn.setAttribute('aria-pressed', String(state.selectedTags.has(tag)));
    btn.addEventListener('click', () => toggleTag(tag));
    return btn;
  });
  els.tags.replaceChildren(...tagButtons);
  els.filters.hidden = availableTags.length === 0;
  els.clearTags.hidden = state.selectedTags.size === 0;
  if (state.selectedTags.size > 0) {
    els.clearTags.textContent = state.selectedTags.size > 1 ? `× Clear (${state.selectedTags.size})` : '× Clear';
  }

  // Filter items and update roulette & list
  const filtered = currentPool();
  const canSpin = filtered.length >= 2;
  els.spin.setAttribute('aria-disabled', String(!canSpin));
  els.spin.tabIndex = canSpin ? 0 : -1;
  els.pickBack.hidden = !canSpin;
  els.pickStack.hidden = filtered.length < 3;
  els.deckHint.hidden = !canSpin;

  if (!state.currentPick || !filtered.includes(state.currentPick)) {
    state.currentPick = drawNextFromPool(filtered, null);
  }
  if (!canSpin) {
    state.nextPick = null;
  } else if (!state.nextPick || !filtered.includes(state.nextPick) || state.nextPick === state.currentPick) {
    state.nextPick = drawNextFromPool(filtered, state.currentPick);
  }
  renderDeck();

  const rows = filtered.map((item) => {
    const li = document.createElement('li');
    const textSpan = document.createElement('span');
    renderRichText(textSpan, item.text, { interactive: true });
    li.append(textSpan);
    return li;
  });
  els.list.replaceChildren(...rows);
  renderSad();
}

// Event wiring
$('home').addEventListener('click', () => {
  state.person = defaultTab();
  state.selectedTags.clear();
  render();
});

els.clearTags.addEventListener('click', () => {
  state.selectedTags.clear();
  render();
});

// Card-deck swipe + tap interaction
let drag = null;
let suppressClick = false;

function updateSheen(e) {
  if (reducedMotion()) return;
  const r = els.spin.getBoundingClientRect();
  els.spin.style.setProperty('--gx', `${e.clientX - r.left}px`);
  els.spin.style.setProperty('--gy', `${e.clientY - r.top}px`);
}

els.spin.addEventListener('pointerdown', (e) => {
  updateSheen(e);
  if (isDeckDisabled() || isAnimating || e.button > 0 || e.target.closest('a')) return;
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, t0: performance.now(), locked: false };
});

els.spin.addEventListener('pointermove', (e) => {
  updateSheen(e);
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x0;
  const dy = e.clientY - drag.y0;
  if (!drag.locked) {
    if (Math.hypot(dx, dy) < 8) return;
    if (Math.abs(dy) > Math.abs(dx)) {
      drag = null;
      return;
    }
    drag.locked = true;
    els.spin.setPointerCapture(e.pointerId);
    els.spin.classList.add('dragging');
  }
  drag.dx = dx;
  const progress = Math.min(1, Math.abs(dx) / 140);
  els.spin.style.transform = `translateX(${dx}px) rotate(${dx * 0.035}deg)`;
  els.spin.style.opacity = String(1 - progress * 0.35);
  els.pickBack.style.transform =
    `translateY(${(1 - progress) * 7}px) scale(${0.962 + progress * 0.038}) rotate(${(1 - progress) * -1.25}deg)`;
  els.pickBack.style.opacity = String(0.68 + progress * 0.32);
});

const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const { dx, t0, locked } = drag;
  drag = null;
  if (!locked) return;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  els.spin.classList.remove('dragging');
  const velocity = Math.abs(dx) / Math.max(1, performance.now() - t0);
  if (Math.abs(dx) > 70 || (velocity > 0.45 && Math.abs(dx) > 24)) {
    dealNext(dx >= 0 ? 1 : -1);
  } else {
    els.spin.style.transform = '';
    els.spin.style.opacity = '';
    els.pickBack.style.transform = '';
    els.pickBack.style.opacity = '';
  }
};

els.spin.addEventListener('pointerup', endDrag);
els.spin.addEventListener('pointercancel', endDrag);
els.spin.addEventListener('click', (e) => {
  if (!suppressClick && !e.target.closest('a')) dealNext();
});

els.spin.addEventListener('keydown', (e) => {
  if (e.target !== els.spin) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    dealNext();
  }
});

els.openSource.addEventListener('click', () => els.dialog.showModal());
$('choose-empty').addEventListener('click', () => chooseFile('main'));
$('choose-dialog').addEventListener('click', () => chooseFile('main'));
$('choose-values-empty').addEventListener('click', () => chooseFile('values'));
$('choose-values-dialog').addEventListener('click', () => chooseFile('values'));
$('sample-empty').addEventListener('click', loadSample);
$('sample-dialog').addEventListener('click', loadSample);
$('sample-values-empty').addEventListener('click', loadSampleValues);

const handleReloadClick = async () => {
  if (isValuesView()) {
    if (state.valuesHandle) await readHandle(state.valuesHandle, { target: 'values', request: true });
    else await chooseFile('values');
  } else if (state.handle) {
    await readHandle(state.handle, { target: 'main', request: true });
  } else {
    await chooseFile('main');
  }
  if (els.dialog.open) els.dialog.close();
};
els.reload.addEventListener('click', handleReloadClick);
els.reloadDialog.addEventListener('click', async () => {
  if (state.handle) await readHandle(state.handle, { target: 'main', request: true });
  else await chooseFile('main');
  if (els.dialog.open) els.dialog.close();
});

els.clearData.addEventListener('click', async () => {
  await dbClear(KEY);
  state.text = '';
  state.filename = '';
  state.updatedAt = null;
  state.handle = null;
  state.people = [];
  state.items = [];
  state.sadItems = [];
  state.ideas = [];
  state.person = state.values.length ? VALUES_TAB : '';
  state.selectedTags.clear();
  state.currentPick = null;
  state.nextPick = null;
  state.deckQueues.clear();
  els.reload.dataset.needsPermission = 'false';
  render();
  els.dialog.close();
  notify('Local data cleared');
});

els.clearValues.addEventListener('click', async () => {
  await dbClear(VALUES_KEY_DB);
  state.valuesText = '';
  state.valuesFilename = '';
  state.valuesUpdatedAt = null;
  state.valuesHandle = null;
  state.values = [];
  if (isValuesView() && !state.people.length && !state.ideas.length) {
    state.person = '';
  }
  render();
  els.dialog.close();
  notify('Values cleared');
});

els.fileInput.addEventListener('change', async () => {
  const file = els.fileInput.files?.[0];
  if (!file) return;
  const text = await file.text();
  if (fileInputTarget === 'values') {
    await loadValuesText(text, { filename: file.name, handle: null });
    state.person = VALUES_TAB;
    render();
    notify(`Loaded values from ${file.name}`);
  } else {
    await loadText(text, { filename: file.name, handle: null });
    notify(`Loaded ${file.name}`);
  }
  els.dialog.close();
});

// Keyboard shortcut: press 'r' to flick card
document.addEventListener('keydown', (e) => {
  if (e.key !== 'r' || e.metaKey || e.ctrlKey || e.altKey || els.dialog.open || isValuesView()) return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (!isDeckDisabled() && !els.app.hidden) dealNext();
});

// Pull-to-refresh deals a fresh card
let pull = null;
const PULL_THRESHOLD = 56;

document.addEventListener('touchstart', (e) => {
  if (
    e.touches.length !== 1 ||
    window.scrollY > 0 ||
    els.spin.scrollTop > 0 ||
    els.dialog.open ||
    els.app.hidden ||
    isValuesView() ||
    isDeckDisabled()
  ) return;
  if (e.target.closest('.controls')) return;
  const t = e.touches[0];
  pull = { x0: t.clientX, y0: t.clientY, dy: 0, active: false, armed: false };
}, { passive: true });

document.addEventListener('touchmove', (e) => {
  if (!pull || e.touches.length !== 1) return;
  if (drag?.locked || window.scrollY > 0) {
    pull = null;
    return;
  }
  const t = e.touches[0];
  const dx = t.clientX - pull.x0;
  const dy = t.clientY - pull.y0;
  if (!pull.active) {
    if (dy < 10) return;
    if (Math.abs(dx) >= dy) {
      pull = null;
      return;
    }
    pull.active = true;
    els.pullHint.classList.add('pulling');
  }
  pull.dy = Math.max(0, dy);
  const offset = Math.min(48, pull.dy * 0.42);
  const ready = pull.dy >= PULL_THRESHOLD;
  if (ready && !pull.armed) {
    pull.armed = true;
    navigator.vibrate?.(10);
  } else if (!ready) {
    pull.armed = false;
  }
  els.pullHint.textContent = ready ? '↻ Release for a new card' : '↓ Pull for a new card';
  els.pullHint.classList.toggle('ready', ready);
  els.pullHint.style.blockSize = `${offset}px`;
  els.pullHint.style.opacity = String(Math.min(1, offset / 32));
}, { passive: true });

const endPull = () => {
  if (!pull) return;
  const shouldDeal = pull.active && pull.dy >= PULL_THRESHOLD;
  pull = null;
  els.pullHint.classList.remove('pulling', 'ready');
  els.pullHint.style.blockSize = '';
  els.pullHint.style.opacity = '';
  if (shouldDeal) dealNext();
};

document.addEventListener('touchend', endPull, { passive: true });
document.addEventListener('touchcancel', endPull, { passive: true });

// Auto-refresh linked files when returning to app
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state.handle) readHandle(state.handle, { target: 'main', request: false, silentUnchanged: true });
  if (state.valuesHandle) readHandle(state.valuesHandle, { target: 'values', request: false, silentUnchanged: true });
});

// Desktop drag & drop
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
});
document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
});
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const target = isValuesView() ? 'values' : 'main';
  const item = e.dataTransfer?.items?.[0];
  if (item?.getAsFileSystemHandle) {
    const handle = await item.getAsFileSystemHandle();
    if (handle?.kind === 'file') {
      await readHandle(handle, { target, request: true });
      return;
    }
  }
  const file = e.dataTransfer?.files?.[0];
  if (file) {
    const text = await file.text();
    if (target === 'values') {
      await loadValuesText(text, { filename: file.name, handle: null });
      notify(`Loaded values from ${file.name}`);
    } else {
      await loadText(text, { filename: file.name, handle: null });
      notify(`Loaded ${file.name}`);
    }
  }
});

// Safari light-dismiss fallback for <dialog closedby="any">
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e, d) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  els.dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, els.dialog); });
  els.dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && outside(e, els.dialog)) els.dialog.close();
  });
}

// PWA File Handling API ("Open with hppy")
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (params) => {
    const handle = params.files?.[0];
    if (handle) await readHandle(handle, { request: true });
  });
}

// Initial hydration from IndexedDB
(async () => {
  const [saved, savedValues] = await Promise.all([
    dbGet(KEY).catch(() => null),
    dbGet(VALUES_KEY_DB).catch(() => null),
  ]);

  if (savedValues?.text) {
    await loadValuesText(savedValues.text, {
      filename: savedValues.filename || 'values.md',
      handle: savedValues.handle || null,
      persist: false,
    });
    state.valuesUpdatedAt = savedValues.updatedAt || null;
  }

  if (saved?.text) {
    await loadText(saved.text, {
      filename: saved.filename || 'list.md',
      handle: saved.handle || null,
      persist: false,
    });
    state.updatedAt = saved.updatedAt || null;
  } else if (savedValues?.text) {
    state.person = VALUES_TAB;
  }

  if (location.search.includes('shared=values')) {
    state.person = VALUES_TAB;
    history.replaceState(null, '', './');
    notify('Updated values from shared note');
  } else if (location.search.includes('shared=1')) {
    history.replaceState(null, '', './');
    notify('Updated from shared note');
  }

  render();

  if (saved?.handle) {
    await readHandle(saved.handle, { target: 'main', request: false, silentUnchanged: true });
  }
  if (savedValues?.handle) {
    await readHandle(savedValues.handle, { target: 'values', request: false, silentUnchanged: true });
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();

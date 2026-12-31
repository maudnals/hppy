import { parseMarkdown, filterItems, collectTags, drawFromDeck, tokenizeText } from './parser.js';

const DB_NAME = 'hppy-db';
const STORE = 'state';
const KEY = 'current';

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
  filters: $('filters'),
  tags: $('tags'),
  clearTags: $('clear-tags'),
  list: $('list'),
  sad: $('sad'),
  fileInput: $('file-input'),
  dialog: $('source-dialog'),
  sourceStatus: $('source-status'),
  reloadDialog: $('reload-dialog'),
  clearData: $('clear-data'),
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
  person: 'all',
  selectedTags: new Set(),
  currentPick: null,
  nextPick: null,
  deckQueues: new Map(),
  kickerIndex: 0,
};

let toastTimer;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbGet() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function dbSet(value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbClear() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(KEY);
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
    state.person = 'all';
  } else if (!state.people.length && state.ideas.length) {
    state.person = IDEAS_KEY;
  } else if (state.person !== 'all' && state.person !== IDEAS_KEY && !state.people.includes(state.person)) {
    state.person = 'all';
  }
  state.currentPick = null;
  state.nextPick = null;
  state.deckQueues.clear();
  if (persist) {
    await dbSet({ text, filename, updatedAt: state.updatedAt, handle });
  }
  render();
}

async function readHandle(handle, { request = false, silentUnchanged = false } = {}) {
  if (!handle) return false;
  try {
    let perm = await handle.queryPermission({ mode: 'read' });
    if (perm !== 'granted' && request) {
      perm = await handle.requestPermission({ mode: 'read' });
    }
    els.reload.dataset.needsPermission = String(perm !== 'granted');
    if (perm !== 'granted') return false;

    const file = await handle.getFile();
    const text = await file.text();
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

async function chooseFile() {
  if ('showOpenFilePicker' in window) {
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: [{ description: 'Markdown or text', accept: { 'text/markdown': ['.md'], 'text/plain': ['.txt'] } }],
      });
      await readHandle(handle, { request: true });
      els.dialog.close();
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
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

function toggleTag(tag) {
  if (state.selectedTags.has(tag)) state.selectedTags.delete(tag);
  else state.selectedTags.add(tag);
  render();
}

const IDEAS_KEY = '__ideas__';
const isIdeasView = () => state.person === IDEAS_KEY;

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

function renderRichText(container, text, { interactive = true } = {}) {
  const nodes = tokenizeText(text).map((tok) => {
    if (tok.type === 'text') return document.createTextNode(tok.value);
    const el = document.createElement(interactive ? 'a' : 'span');
    el.className = 'item-link';
    el.textContent = tok.label;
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
  });
  container.replaceChildren(...nodes);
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
  if (isIdeasView()) {
    document.documentElement.dataset.theme = 'ideas';
    return;
  }
  if (state.person === 'all') {
    delete document.documentElement.dataset.theme;
    return;
  }
  const key = state.person.trim().toLowerCase();
  const idx = state.people.indexOf(state.person);
  document.documentElement.dataset.theme =
    NAMED_THEMES[key] || THEME_CYCLE[Math.max(idx, 0) % THEME_CYCLE.length];
}

function renderSad() {
  const visible = isIdeasView()
    ? []
    : state.person === 'all'
      ? state.sadItems
      : state.sadItems.filter((item) => item.person === state.person);

  els.sad.hidden = visible.length === 0;
  if (!visible.length) {
    els.sad.replaceChildren();
    return;
  }

  const appendItems = (parent, items) => {
    items.forEach((item, i) => {
      if (i > 0) {
        const sep = document.createElement('span');
        sep.className = 'sad-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '•';
        parent.append(sep);
      }
      const span = document.createElement('span');
      renderRichText(span, item.text, { interactive: true });
      parent.append(span);
    });
  };

  if (state.person !== 'all') {
    const p = document.createElement('p');
    const label = document.createElement('span');
    label.className = 'sad-label';
    label.textContent = 'Sad? Could be one of these: ';
    p.append(label);
    appendItems(p, visible);
    els.sad.replaceChildren(p);
    return;
  }

  const heading = document.createElement('p');
  heading.className = 'sad-label';
  heading.textContent = 'Sad? Could be one of these:';

  const lines = [heading];
  for (const person of state.people) {
    const group = visible.filter((item) => item.person === person);
    if (!group.length) continue;
    const p = document.createElement('p');
    const who = document.createElement('span');
    who.className = 'sad-label';
    who.textContent = person;
    p.append(who, document.createTextNode(' — '));
    appendItems(p, group);
    lines.push(p);
  }
  els.sad.replaceChildren(...lines);
}

function render() {
  syncTheme();
  const hasItems = state.items.length > 0 || state.sadItems.length > 0 || state.ideas.length > 0;
  els.empty.hidden = hasItems;
  els.app.hidden = !hasItems;
  els.who.hidden = !hasItems;
  els.reload.hidden = !hasItems;
  els.reloadDialog.hidden = !state.handle;
  els.clearData.hidden = !hasItems;

  const when = state.updatedAt
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(state.updatedAt)
    : '';
  const parts = [];
  if (state.items.length) parts.push(`${state.items.length} happy`);
  if (state.sadItems.length) parts.push(`${state.sadItems.length} sad`);
  if (state.ideas.length) parts.push(`${state.ideas.length} ideas`);
  els.sourceStatus.textContent = hasItems
    ? `${state.filename} · ${parts.join(' · ')}${when ? ` · ${when}` : ''}`
    : 'No file loaded yet.';

  if (!hasItems) return;

  // Populate 1-tap person segmented bar (+ separated Ideas pill)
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

  const whoNodes = [];
  if (state.people.length) {
    whoNodes.push(makeWhoBtn('all', 'All'), ...state.people.map((p) => makeWhoBtn(p, p)));
  }
  if (state.ideas.length) {
    if (whoNodes.length) {
      const sep = document.createElement('span');
      sep.className = 'who-sep';
      sep.setAttribute('aria-hidden', 'true');
      whoNodes.push(sep);
    }
    whoNodes.push(makeWhoBtn(IDEAS_KEY, 'Ideas'));
  }
  els.who.replaceChildren(...whoNodes);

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

    if (!isIdeasView() && state.person === 'all' && state.people.length > 1) {
      const whoSpan = document.createElement('span');
      whoSpan.className = 'item-who';
      whoSpan.textContent = item.person;
      li.append(whoSpan);
    }
    return li;
  });
  els.list.replaceChildren(...rows);
  renderSad();
}

// Event wiring
$('home').addEventListener('click', () => {
  state.person = 'all';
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
$('choose-empty').addEventListener('click', chooseFile);
$('choose-dialog').addEventListener('click', chooseFile);
$('sample-empty').addEventListener('click', loadSample);
$('sample-dialog').addEventListener('click', loadSample);

const handleReloadClick = async () => {
  if (state.handle) await readHandle(state.handle, { request: true });
  else await chooseFile();
  if (els.dialog.open) els.dialog.close();
};
els.reload.addEventListener('click', handleReloadClick);
els.reloadDialog.addEventListener('click', handleReloadClick);

els.clearData.addEventListener('click', async () => {
  await dbClear();
  state.text = '';
  state.filename = '';
  state.updatedAt = null;
  state.handle = null;
  state.people = [];
  state.items = [];
  state.sadItems = [];
  state.ideas = [];
  state.person = 'all';
  state.selectedTags.clear();
  state.currentPick = null;
  state.nextPick = null;
  state.deckQueues.clear();
  els.reload.dataset.needsPermission = 'false';
  render();
  els.dialog.close();
  notify('Local data cleared');
});

els.fileInput.addEventListener('change', async () => {
  const file = els.fileInput.files?.[0];
  if (!file) return;
  await loadText(await file.text(), { filename: file.name, handle: null });
  els.dialog.close();
  notify(`Loaded ${file.name}`);
});

// Keyboard shortcut: press 'r' to flick card
document.addEventListener('keydown', (e) => {
  if (e.key !== 'r' || e.metaKey || e.ctrlKey || e.altKey || els.dialog.open) return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (!isDeckDisabled() && !els.app.hidden) dealNext();
});

// Pull-to-refresh deals a fresh card
let pull = null;
const PULL_THRESHOLD = 56;

document.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1 || window.scrollY > 0 || els.spin.scrollTop > 0 || els.dialog.open || els.app.hidden || isDeckDisabled()) return;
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

// Auto-refresh linked file when returning to app
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.handle) {
    readHandle(state.handle, { request: false, silentUnchanged: true });
  }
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
  const item = e.dataTransfer?.items?.[0];
  if (item?.getAsFileSystemHandle) {
    const handle = await item.getAsFileSystemHandle();
    if (handle?.kind === 'file') {
      await readHandle(handle, { request: true });
      return;
    }
  }
  const file = e.dataTransfer?.files?.[0];
  if (file) {
    await loadText(await file.text(), { filename: file.name, handle: null });
    notify(`Loaded ${file.name}`);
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
  const saved = await dbGet().catch(() => null);
  if (saved?.text) {
    await loadText(saved.text, {
      filename: saved.filename || 'list.md',
      handle: saved.handle || null,
      persist: false,
    });
    state.updatedAt = saved.updatedAt || null;
    render();
    if (saved.handle) {
      await readHandle(saved.handle, { request: false, silentUnchanged: true });
    }
  } else {
    render();
  }

  if (location.search.includes('shared=1')) {
    history.replaceState(null, '', './');
    notify('Updated from shared note');
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();

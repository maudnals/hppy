const H1_RE = /^#\s+(.+?)\s*#*$/;
const H2_RE = /^##\s+(.+?)\s*#*$/;
const H3_RE = /^###\s+(.+?)\s*#*$/;
const MOOD_HAPPY_RE = /^happ(?:y|iness)(?:\s+makers)?$/i;
const MOOD_SAD_RE = /^sad(?:ness)?(?:\s+makers)?$/i;
const IDEAS_RE = /^ideas$/i;
const BULLET_RE = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)(.+)$/;
const TAG_RE = /(?:^|\s)#([\p{L}\p{N}][\p{L}\p{N}_-]*)/gu;

function moodOf(heading) {
  if (MOOD_HAPPY_RE.test(heading)) return 'happy';
  if (MOOD_SAD_RE.test(heading)) return 'sad';
  return null;
}

function hasMoodAt(lines, re) {
  return lines.some((l) => {
    const m = l.match(re);
    return m && moodOf(m[1].trim()) !== null;
  });
}

export function parseMarkdown(markdown = '') {
  const lines = markdown.split(/\r?\n/);
  const hasH1 = lines.some((l) => H1_RE.test(l));
  const hasH2 = lines.some((l) => H2_RE.test(l));
  const hasMoodH3 = hasH2 && hasMoodAt(lines, H3_RE);
  const hasMoodH2 = !hasMoodH3 && hasH1 && hasMoodAt(lines, H2_RE);

  const personRe = hasMoodH3 ? H2_RE : hasMoodH2 || !hasH2 ? H1_RE : H2_RE;
  const moodRe = hasMoodH3 ? H3_RE : hasMoodH2 ? H2_RE : null;
  const people = [];
  const peopleSet = new Set();
  const items = [];
  const sadItems = [];
  const ideas = [];
  let currentPerson = null;
  let currentMode = 'happy';

  for (const rawLine of lines) {
    const personMatch = rawLine.match(personRe);
    if (personMatch) {
      const heading = personMatch[1].trim();
      if (IDEAS_RE.test(heading)) {
        currentPerson = null;
        currentMode = 'ideas';
        continue;
      }
      currentPerson = heading;
      currentMode = 'happy';
      if (currentPerson && !peopleSet.has(currentPerson)) {
        peopleSet.add(currentPerson);
        people.push(currentPerson);
      }
      continue;
    }

    if (moodRe && currentMode !== 'ideas') {
      const moodMatch = rawLine.match(moodRe);
      if (moodMatch) {
        const mood = moodOf(moodMatch[1].trim());
        if (mood) currentMode = mood;
        continue;
      }
    }

    const bulletMatch = rawLine.match(BULLET_RE);
    if (!bulletMatch) continue;

    const rawBody = bulletMatch[1];
    const tags = [];
    const tagSet = new Set();

    const text = rawBody
      .replace(TAG_RE, (_, tag) => {
        const normalized = tag.toLowerCase();
        if (!tagSet.has(normalized)) {
          tagSet.add(normalized);
          tags.push(normalized);
        }
        return ' ';
      })
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!text) continue;

    if (currentMode === 'ideas') {
      ideas.push({ text, tags });
      continue;
    }

    const person = currentPerson || 'General';
    if (!peopleSet.has(person)) {
      peopleSet.add(person);
      people.push(person);
    }

    if (currentMode === 'sad') {
      sadItems.push({ person, text });
    } else {
      items.push({ person, text, tags });
    }
  }

  return { people, items, sadItems, ideas };
}

export function filterItems(items, { person = 'all', tags = [] } = {}) {
  const activeTags = [...tags];
  return items.filter((item) => {
    if (person !== 'all' && item.person !== person) return false;
    return !activeTags.length || activeTags.some((tag) => item.tags.includes(tag));
  });
}

export function collectTags(items, person = 'all') {
  const tags = new Set();
  for (const item of items) {
    if (person !== 'all' && item.person !== person) continue;
    for (const tag of item.tags) tags.add(tag);
  }
  return [...tags].toSorted((a, b) => a.localeCompare(b));
}

function randomInt(max) {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

export function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pickRandom(items, previous = null) {
  if (!items.length) return null;
  if (items.length === 1) return items[0];
  const pool = previous ? items.filter((item) => item !== previous) : items;
  const candidates = pool.length ? pool : items;
  return candidates[randomInt(candidates.length)];
}

export function drawFromDeck(items, queue, avoid = null) {
  if (!items.length) return { item: null, queue: [] };
  if (items.length === 1) return { item: items[0], queue: [] };

  const itemSet = new Set(items);
  let nextQueue = queue.filter((entry) => itemSet.has(entry) && entry !== avoid);

  if (!nextQueue.length) {
    nextQueue = shuffle(items);
    if (avoid && nextQueue[0] === avoid) {
      const swapIdx = 1 + randomInt(nextQueue.length - 1);
      [nextQueue[0], nextQueue[swapIdx]] = [nextQueue[swapIdx], nextQueue[0]];
    }
  }

  const [item, ...rest] = nextQueue;
  return { item, queue: rest };
}

const LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+)/g;

function safeUrl(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

export function tokenizeText(text = '') {
  const tokens = [];
  let lastIndex = 0;

  for (const match of text.matchAll(LINK_RE)) {
    const [full, mdLabel, mdHref, bareRaw] = match;
    let start = match.index;
    let end = start + full.length;
    let href = mdHref;
    let label = mdLabel;

    if (bareRaw) {
      const trimmed = bareRaw.replace(/[.,;:!?]+$/, '');
      end = start + trimmed.length;
      href = trimmed;
    }

    const parsed = safeUrl(href);
    if (!parsed) continue;

    if (start > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, start) });
    }
    tokens.push({
      type: 'link',
      label: label ? label.trim() : parsed.hostname.replace(/^www\./, ''),
      href: parsed.href,
    });
    lastIndex = end;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}

const INLINE_RE =
  /`([^`\n]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+)|\*\*\*([^*\n]+)\*\*\*|\*\*([^*\n]+)\*\*|(?<!\w)__([^_\n]+)__(?!\w)|~~([^~\n]+)~~|\*([^*\n]+)\*|(?<!\w)_([^_\n]+)_(?!\w)/g;

export function tokenizeInline(text = '') {
  const tokens = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_RE)) {
    const [full, code, mdLabel, mdHref, bareRaw, boldItalic, boldStar, boldUnder, strike, emStar, emUnder] = match;
    const start = match.index;
    let end = start + full.length;

    if (bareRaw) {
      const trimmed = bareRaw.replace(/[.,;:!?]+$/, '');
      const parsed = safeUrl(trimmed);
      if (!parsed) continue;
      end = start + trimmed.length;
      if (start > lastIndex) tokens.push({ type: 'text', value: text.slice(lastIndex, start) });
      tokens.push({ type: 'link', label: parsed.hostname.replace(/^www\./, ''), href: parsed.href });
      lastIndex = end;
      continue;
    }

    if (mdHref) {
      const parsed = safeUrl(mdHref);
      if (!parsed) continue;
      if (start > lastIndex) tokens.push({ type: 'text', value: text.slice(lastIndex, start) });
      tokens.push({ type: 'link', label: mdLabel.trim(), href: parsed.href });
      lastIndex = end;
      continue;
    }

    if (start > lastIndex) tokens.push({ type: 'text', value: text.slice(lastIndex, start) });

    if (code !== undefined) {
      tokens.push({ type: 'code', value: code });
    } else if (boldItalic !== undefined) {
      tokens.push({ type: 'strong', children: [{ type: 'em', children: tokenizeInline(boldItalic) }] });
    } else if (boldStar !== undefined || boldUnder !== undefined) {
      tokens.push({ type: 'strong', children: tokenizeInline(boldStar ?? boldUnder) });
    } else if (strike !== undefined) {
      tokens.push({ type: 's', children: tokenizeInline(strike) });
    } else if (emStar !== undefined || emUnder !== undefined) {
      tokens.push({ type: 'em', children: tokenizeInline(emStar ?? emUnder) });
    }
    lastIndex = end;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}

const UNORDERED_RE = /^\s*[-*+]\s+(?:\[[ xX]\]\s+)?(.+)$/;
const ORDERED_RE = /^\s*\d+\.\s+(.+)$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;
const HR_RE = /^\s*(?:[-*_]\s*){3,}$/;
const SUBHEAD_RE = /^#{3,6}\s+(.+?)\s*#*$/;

export function parseValuesMarkdown(markdown = '') {
  const lines = markdown.split(/\r?\n/);
  const hasH2 = lines.some((l) => H2_RE.test(l));
  const titleRe = hasH2 ? H2_RE : H1_RE;

  const sections = [];
  let current = null;
  let paraLines = [];
  let quoteLines = [];
  let listType = null;
  let listItems = [];

  const ensureSection = () => {
    if (!current) {
      current = { title: '', blocks: [] };
      sections.push(current);
    }
  };

  const flushPara = () => {
    if (!paraLines.length) return;
    ensureSection();
    current.blocks.push({ type: 'p', text: paraLines.join(' ') });
    paraLines = [];
  };

  const flushQuote = () => {
    if (!quoteLines.length) return;
    ensureSection();
    current.blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
    quoteLines = [];
  };

  const flushList = () => {
    if (!listItems.length) return;
    ensureSection();
    current.blocks.push({ type: listType, items: listItems });
    listType = null;
    listItems = [];
  };

  const flushAll = () => {
    flushPara();
    flushQuote();
    flushList();
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (hasH2 && H1_RE.test(rawLine)) continue;

    const titleMatch = rawLine.match(titleRe);
    if (titleMatch) {
      flushAll();
      current = { title: titleMatch[1].trim(), blocks: [] };
      sections.push(current);
      continue;
    }

    if (!trimmed) {
      flushAll();
      continue;
    }

    const subMatch = rawLine.match(SUBHEAD_RE);
    if (subMatch) {
      flushAll();
      ensureSection();
      current.blocks.push({ type: 'h3', text: subMatch[1].trim() });
      continue;
    }

    if (HR_RE.test(rawLine)) {
      flushAll();
      ensureSection();
      current.blocks.push({ type: 'hr' });
      continue;
    }

    const quoteMatch = rawLine.match(QUOTE_RE);
    if (quoteMatch) {
      flushPara();
      flushList();
      if (quoteMatch[1].trim()) quoteLines.push(quoteMatch[1].trim());
      continue;
    }

    const ulMatch = rawLine.match(UNORDERED_RE);
    if (ulMatch) {
      flushPara();
      flushQuote();
      if (listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push(ulMatch[1].trim());
      continue;
    }

    const olMatch = rawLine.match(ORDERED_RE);
    if (olMatch) {
      flushPara();
      flushQuote();
      if (listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push(olMatch[1].trim());
      continue;
    }

    flushQuote();
    flushList();
    paraLines.push(trimmed);
  }

  flushAll();

  return sections.filter((s) => s.title || s.blocks.length);
}

const H1_RE = /^#\s+(.+?)\s*#*$/;
const H2_RE = /^##\s+(.+?)\s*#*$/;
const BULLET_RE = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)(.+)$/;
const TAG_RE = /(?:^|\s)#([\p{L}\p{N}][\p{L}\p{N}_-]*)/gu;

export function parseMarkdown(markdown = '') {
  const lines = markdown.split(/\r?\n/);
  const headingRe = lines.some((l) => H2_RE.test(l)) ? H2_RE : H1_RE;
  const people = [];
  const peopleSet = new Set();
  const items = [];
  let currentPerson = null;

  for (const rawLine of lines) {
    const headingMatch = rawLine.match(headingRe);
    if (headingMatch) {
      currentPerson = headingMatch[1].trim();
      if (currentPerson && !peopleSet.has(currentPerson)) {
        peopleSet.add(currentPerson);
        people.push(currentPerson);
      }
      continue;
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

    const person = currentPerson || 'General';
    if (!peopleSet.has(person)) {
      peopleSet.add(person);
      people.push(person);
    }

    items.push({ person, text, tags });
  }

  return { people, items };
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

export function pickRandom(items, previous = null) {
  if (!items.length) return null;
  if (items.length === 1) return items[0];
  const pool = previous ? items.filter((item) => item !== previous) : items;
  const candidates = pool.length ? pool : items;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return candidates[buf[0] % candidates.length];
}

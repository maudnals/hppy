import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseMarkdown,
  parseValuesMarkdown,
  filterItems,
  collectTags,
  pickRandom,
  drawFromDeck,
  tokenizeText,
  tokenizeInline,
} from '../parser.js';

describe('parseMarkdown', () => {
  it('parses ## headings as people and extracts inline #tags', () => {
    const md = [
      '# Happiness Makers',
      '',
      '## Me',
      '- Coffee on the balcony #quick #home',
      '* Trail run #Outdoors #energy #outdoors',
      '',
      '## Us',
      '- [ ] Sunset walk #outdoors #free',
      'Some plain note to ignore',
      '',
      '## Kid',
      '+ Blanket fort #home #play',
    ].join('\n');

    const { people, items } = parseMarkdown(md);
    assert.deepEqual(people, ['Me', 'Us', 'Kid']);
    assert.equal(items.length, 4);
    assert.deepEqual(items[0], {
      person: 'Me',
      text: 'Coffee on the balcony',
      tags: ['quick', 'home'],
    });
    assert.deepEqual(items[1], {
      person: 'Me',
      text: 'Trail run',
      tags: ['outdoors', 'energy'],
    });
    assert.deepEqual(items[2], {
      person: 'Us',
      text: 'Sunset walk',
      tags: ['outdoors', 'free'],
    });
    assert.deepEqual(items[3], {
      person: 'Kid',
      text: 'Blanket fort',
      tags: ['home', 'play'],
    });
  });

  it('handles Unicode tags, CRLF line endings, and items before any heading', () => {
    const md = '- Café au soleil #été #extérieur\r\n## Me\r\n- Nap #cozy-time';
    const { people, items } = parseMarkdown(md);
    assert.deepEqual(people, ['General', 'Me']);
    assert.deepEqual(items[0], {
      person: 'General',
      text: 'Café au soleil',
      tags: ['été', 'extérieur'],
    });
    assert.deepEqual(items[1].tags, ['cozy-time']);
  });

  it('merges duplicate headings without repeating them in people', () => {
    const md = '## Me\n- A #one\n## Us\n- B\n## Me\n- C #two';
    const { people, items } = parseMarkdown(md);
    assert.deepEqual(people, ['Me', 'Us']);
    assert.equal(items.length, 3);
    assert.equal(items[2].person, 'Me');
  });

  it('falls back to top-level # headings when no ## headings exist', () => {
    const md = '# Me\n- Coffee #quick\n\n# Partner\n- Bath #cozy';
    const { people, items, sadItems } = parseMarkdown(md);
    assert.deepEqual(people, ['Me', 'Partner']);
    assert.equal(items.length, 2);
    assert.equal(sadItems.length, 0);
    assert.equal(items[0].person, 'Me');
    assert.equal(items[1].person, 'Partner');
  });

  it('parses # Person with ## happy and ## sad subsections', () => {
    const md = [
      '# Me',
      '## happy',
      '- Coffee #quick',
      '## sad',
      '- Poor sleep',
      '- Skipped lunch',
      '',
      '# Kid',
      '- Blanket fort #play',
      '## Sadness makers',
      '- Hungry',
      '- Overtired',
    ].join('\n');

    const { people, items, sadItems } = parseMarkdown(md);
    assert.deepEqual(people, ['Me', 'Kid']);
    assert.deepEqual(items, [
      { person: 'Me', text: 'Coffee', tags: ['quick'] },
      { person: 'Kid', text: 'Blanket fort', tags: ['play'] },
    ]);
    assert.deepEqual(sadItems, [
      { person: 'Me', text: 'Poor sleep' },
      { person: 'Me', text: 'Skipped lunch' },
      { person: 'Kid', text: 'Hungry' },
      { person: 'Kid', text: 'Overtired' },
    ]);
  });

  it('parses ## Person with ### happy and ### sad subsections (ignoring # doc title)', () => {
    const md = [
      '# Happiness & Sadness',
      '',
      '## Me',
      '### happy',
      '- Walk #outdoors',
      '### sad',
      '- Poor sleep',
      '',
      '## Partner',
      '### happy',
      '- Pastry #food',
      '### sad',
      '- Too many meetings',
    ].join('\n');

    const { people, items, sadItems } = parseMarkdown(md);
    assert.deepEqual(people, ['Me', 'Partner']);
    assert.deepEqual(items, [
      { person: 'Me', text: 'Walk', tags: ['outdoors'] },
      { person: 'Partner', text: 'Pastry', tags: ['food'] },
    ]);
    assert.deepEqual(sadItems, [
      { person: 'Me', text: 'Poor sleep' },
      { person: 'Partner', text: 'Too many meetings' },
    ]);
  });

  it('extracts ## Ideas (and # Ideas) separately from people with optional #tags', () => {
    const md = [
      '## Me',
      '### Happy',
      '- Walk #outdoors',
      '### Sad',
      '- Tired',
      '',
      '## Ideas',
      '- Be gentle with yourself #mindset #quote',
      '- Drink water first',
    ].join('\n');

    const { people, items, sadItems, ideas } = parseMarkdown(md);
    assert.deepEqual(people, ['Me']);
    assert.equal(items.length, 1);
    assert.equal(sadItems.length, 1);
    assert.deepEqual(ideas, [
      { text: 'Be gentle with yourself', tags: ['mindset', 'quote'] },
      { text: 'Drink water first', tags: [] },
    ]);
    assert.deepEqual(collectTags(ideas, 'all'), ['mindset', 'quote']);
    assert.equal(filterItems(ideas, { person: 'all', tags: ['quote'] }).length, 1);
  });
});

describe('filterItems & collectTags', () => {
  const { items } = parseMarkdown([
    '## Me',
    '- Walk #outdoors #free',
    '- Tea #home #free',
    '## Kid',
    '- Fort #home #play',
  ].join('\n'));

  it('filters by person and ORs multiple tags', () => {
    assert.equal(filterItems(items, { person: 'all', tags: [] }).length, 3);
    assert.equal(filterItems(items, { person: 'Me', tags: [] }).length, 2);
    assert.deepEqual(
      filterItems(items, { person: 'Me', tags: ['outdoors', 'home'] }).map((i) => i.text),
      ['Walk', 'Tea'],
    );
    assert.deepEqual(
      filterItems(items, { person: 'Kid', tags: ['outdoors', 'play'] }).map((i) => i.text),
      ['Fort'],
    );
    assert.equal(filterItems(items, { person: 'Kid', tags: ['outdoors'] }).length, 0);
  });

  it('collects sorted unique tags scoped to selected person', () => {
    assert.deepEqual(collectTags(items, 'all'), ['free', 'home', 'outdoors', 'play']);
    assert.deepEqual(collectTags(items, 'Kid'), ['home', 'play']);
  });
});

describe('pickRandom', () => {
  it('returns null for empty list and single item for length 1', () => {
    assert.equal(pickRandom([]), null);
    const single = [{ person: 'Me', text: 'Tea', tags: [] }];
    assert.equal(pickRandom(single, single[0]), single[0]);
  });

  it('never repeats the previous item when 2+ items exist', () => {
    const items = [
      { person: 'Me', text: 'A', tags: [] },
      { person: 'Me', text: 'B', tags: [] },
    ];
    let prev = items[0];
    for (let i = 0; i < 20; i++) {
      const next = pickRandom(items, prev);
      assert.notEqual(next, prev);
      prev = next;
    }
  });
});

describe('drawFromDeck', () => {
  it('cycles through every item once without repeats before reshuffling', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ text: `Item ${i}` }));
    let queue = [];
    let prev = null;
    const firstPass = [];

    for (let i = 0; i < items.length; i++) {
      const res = drawFromDeck(items, queue, prev);
      firstPass.push(res.item);
      prev = res.item;
      queue = res.queue;
    }

    assert.equal(new Set(firstPass).size, items.length);

    // Next draw reshuffles without repeating the last drawn item
    const nextRes = drawFromDeck(items, queue, prev);
    assert.notEqual(nextRes.item, prev);
  });
});

describe('tokenizeText', () => {
  it('parses markdown links and bare URLs while trimming trailing punctuation', () => {
    assert.deepEqual(
      tokenizeText('Bake tart [recipe](https://example.com/tart) or visit https://www.asoftmurmur.com/.'),
      [
        { type: 'text', value: 'Bake tart ' },
        { type: 'link', label: 'recipe', href: 'https://example.com/tart' },
        { type: 'text', value: ' or visit ' },
        { type: 'link', label: 'asoftmurmur.com', href: 'https://www.asoftmurmur.com/' },
        { type: 'text', value: '.' },
      ],
    );
  });

  it('ignores non-http(s) links safely as plain text', () => {
    assert.deepEqual(
      tokenizeText('Bad [click](javascript:alert(1)) text'),
      [{ type: 'text', value: 'Bad [click](javascript:alert(1)) text' }],
    );
  });
});

describe('parseValuesMarkdown', () => {
  it('parses ## Value headings with paragraphs and bullet lists (ignoring # doc title)', () => {
    const md = [
      '# Personal Values',
      '',
      '## Curiosity',
      'Stay open and ask honest questions.',
      'Keep learning every day.',
      '',
      '- Try new things',
      '- Follow wonder',
      '',
      '## Presence',
      'Be where my feet are.',
    ].join('\n');

    assert.deepEqual(parseValuesMarkdown(md), [
      {
        title: 'Curiosity',
        blocks: [
          { type: 'p', text: 'Stay open and ask honest questions. Keep learning every day.' },
          { type: 'ul', items: ['Try new things', 'Follow wonder'] },
        ],
      },
      {
        title: 'Presence',
        blocks: [{ type: 'p', text: 'Be where my feet are.' }],
      },
    ]);
  });

  it('falls back to top-level # headings when no ## headings exist', () => {
    const md = '# Kindness\nBe gentle.\n\n# Courage\nSpeak honestly.';
    assert.deepEqual(parseValuesMarkdown(md), [
      { title: 'Kindness', blocks: [{ type: 'p', text: 'Be gentle.' }] },
      { title: 'Courage', blocks: [{ type: 'p', text: 'Speak honestly.' }] },
    ]);
  });

  it('parses subheadings, blockquotes, ordered lists, and horizontal rules', () => {
    const md = [
      '## Growth',
      '### Practice',
      '> Stay curious.',
      '1. First step',
      '2. Second step',
      '---',
      'Keep going.',
    ].join('\n');

    assert.deepEqual(parseValuesMarkdown(md), [
      {
        title: 'Growth',
        blocks: [
          { type: 'h3', text: 'Practice' },
          { type: 'blockquote', text: 'Stay curious.' },
          { type: 'ol', items: ['First step', 'Second step'] },
          { type: 'hr' },
          { type: 'p', text: 'Keep going.' },
        ],
      },
    ]);
  });
});

describe('tokenizeInline', () => {
  it('parses bold, italic, bold-italic, strikethrough, code, and links safely', () => {
    assert.deepEqual(
      tokenizeInline('Be **bold**, *calm*, ***both***, ~~rushed~~, `present`, and visit https://example.com/a_b_c.'),
      [
        { type: 'text', value: 'Be ' },
        { type: 'strong', children: [{ type: 'text', value: 'bold' }] },
        { type: 'text', value: ', ' },
        { type: 'em', children: [{ type: 'text', value: 'calm' }] },
        { type: 'text', value: ', ' },
        { type: 'strong', children: [{ type: 'em', children: [{ type: 'text', value: 'both' }] }] },
        { type: 'text', value: ', ' },
        { type: 's', children: [{ type: 'text', value: 'rushed' }] },
        { type: 'text', value: ', ' },
        { type: 'code', value: 'present' },
        { type: 'text', value: ', and visit ' },
        { type: 'link', label: 'example.com', href: 'https://example.com/a_b_c' },
        { type: 'text', value: '.' },
      ],
    );
  });

  it('does not italicize underscores inside words', () => {
    assert.deepEqual(
      tokenizeInline('keep_this_plain and _italic_'),
      [
        { type: 'text', value: 'keep_this_plain and ' },
        { type: 'em', children: [{ type: 'text', value: 'italic' }] },
      ],
    );
  });
});

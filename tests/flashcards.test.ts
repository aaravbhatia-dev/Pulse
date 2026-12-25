import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHAPTERS, SUBJECT_CODES } from '../lib/syllabus';

const DIR = join(process.cwd(), 'content', 'flashcards');

test('starter flashcards: every deck is a real syllabus topic and every card is well formed', () => {
  for (const subject of SUBJECT_CODES) {
    const topics = new Set(CHAPTERS[subject].flatMap((c) => c.topics.map((t) => t.number)));
    const decks = JSON.parse(readFileSync(join(DIR, `${subject}.json`), 'utf8')) as Record<string, unknown[]>;
    for (const [topic, cards] of Object.entries(decks)) {
      assert.ok(topics.has(topic), `${subject} ${topic} is not a syllabus topic`);
      assert.ok(Array.isArray(cards) && cards.length >= 4, `${subject} ${topic}: at least 4 cards`);
      const fronts = new Set<string>();
      for (const card of cards) {
        assert.ok(Array.isArray(card) && (card.length === 2 || card.length === 3), `${subject} ${topic}: card shape`);
        const [front, back, terms] = card as [unknown, unknown, unknown];
        assert.ok(typeof front === 'string' && front.trim().length > 0 && front.length <= 300, `${subject} ${topic}: front`);
        assert.ok(typeof back === 'string' && back.trim().length > 0 && back.length <= 700, `${subject} ${topic}: back of “${String(front)}”`);
        if (terms !== undefined) assert.ok(Array.isArray(terms) && terms.every((t) => typeof t === 'string' && t.length > 0), `${subject} ${topic}: key terms of “${front}”`);
        assert.ok(!fronts.has(front), `${subject} ${topic}: repeated card “${front}”`);
        fronts.add(front);
      }
    }
  }
});

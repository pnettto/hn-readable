// Parser checks against saved, logged-out HN pages. If HN changes its markup, these fail
// before either the extension or the site silently renders blanks.
// Refresh fixtures: curl -A x https://news.ycombinator.com/news -o tests/fixtures/news.html (etc.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const root = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

// Loads the shared scripts into a fresh window built from a fixture page.
const load = (fixture) => {
  const { window, document } = parseHTML(read(`tests/fixtures/${fixture}`));
  const ctx = vm.createContext({ window, document, location: new URL('https://news.ycombinator.com/'), URL, URLSearchParams, Date, console });
  ctx.HNX = {};
  for (const f of ['shared/config.js', 'shared/content/util.js', 'shared/content/parse.js']) vm.runInContext(read(f), ctx, { filename: f });
  return { HNX: ctx.HNX, document };
};

const bigbox = (document) => document.getElementById('bigbox').querySelector('td');

test('front page stories', () => {
  const { HNX, document } = load('news.html');
  const stories = HNX.parse.stories(bigbox(document));
  assert.equal(stories.length, 30);
  for (const s of stories) {
    assert.match(s.id, /^\d+$/);
    assert.ok(s.title, `title for ${s.id}`);
    assert.ok(s.url, `url for ${s.id}`);
    assert.ok(s.date instanceof Date && !Number.isNaN(+s.date), `date for ${s.id}`);
  }
  const regular = stories.filter((s) => !s.isJob);
  assert.ok(regular.length > 20);
  // Logged-out pages drop the .hnuser class; authors must still come through.
  assert.ok(regular.every((s) => s.user && s.userHref?.startsWith('user?id=')), 'every story has an author');
  assert.ok(regular.every((s) => Number.isInteger(s.score)), 'every story has a score');
  assert.ok(regular.some((s) => s.comments > 0), 'comment counts are parsed');
  assert.ok(stories.some((s) => s.host), 'external stories have a host');
  assert.equal(stories[0].rank, 1);
  assert.match(HNX.parse.moreLink(bigbox(document)), /p=2/);
});

test('past front page', () => {
  const { HNX, document } = load('front.html');
  const stories = HNX.parse.stories(bigbox(document));
  assert.equal(stories.length, 30);
  assert.match(HNX.parse.moreLink(bigbox(document)), /day=2026-11-20.*p=2/);
});

test('thread', () => {
  const { HNX, document } = load('item.html');
  const box = bigbox(document);
  const story = HNX.parse.stories(box.querySelector('table.fatitem'))[0];
  assert.ok(story?.title);
  const comments = HNX.parse.comments(box.querySelector('table.comment-tree'));
  assert.ok(comments.length > 10);
  assert.equal(comments[0].depth, 0);
  assert.ok(comments.some((c) => c.depth > 0), 'nested replies have a depth');
  const live = comments.filter((c) => !c.deleted);
  assert.ok(live.every((c) => c.user && c.textEl), 'comments have an author and text');
  assert.ok(live.every((c) => c.date instanceof Date), 'comments have a date');
  assert.ok(live.some((c) => c.replyHref?.startsWith('reply?id=')), 'reply links are found');
});

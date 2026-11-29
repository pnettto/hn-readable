// Routing checks for the Cloudflare Worker (no network: only paths that don't reach HN).
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const { default: worker } = await import('../web/src/worker.js');

const served = [];
const env = {
  ASSETS: {
    fetch: async (req) => {
      const path = new URL(req.url).pathname;
      served.push(path);
      return path === '/' || path === '/app/main.js' ? new Response('ok') : new Response('nf', { status: 404 });
    },
  },
};
const ctx = { waitUntil: () => {} };
const get = (path, init) => worker.fetch(new Request(`https://news.example${path}`, init), env, ctx);

test('app pages serve index.html', async () => {
  for (const path of ['/', '/news', '/best', '/front?day=2026-11-20', '/stats', '/item?id=1']) {
    served.length = 0;
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.deepEqual(served, ['/'], path);
  }
});

test('static assets are served as-is', async () => {
  assert.equal((await get('/app/main.js')).status, 200);
});

test('other HN paths redirect to HN', async () => {
  const res = await get('/user?id=pg');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://news.ycombinator.com/user?id=pg');
});

test('page proxy rejects unknown pages and bad ids', async () => {
  assert.equal((await get('/api/page?path=user')).status, 400);
  assert.equal((await get('/api/page?path=item&id=abc')).status, 400);
});

test('stats rejects malformed days', async () => {
  assert.equal((await get('/api/stats/day?day=yesterday')).status, 400);
});

test('topics report disabled without a key', async () => {
  const res = await get('/api/topics', { method: 'POST', body: '{"stories":[]}' });
  assert.deepEqual(await res.json(), { disabled: true, topics: {} });
});

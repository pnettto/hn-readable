// HN Readable as a site: serves the static app, proxies the few HN pages it renders
// (fetched logged out, cached at the edge), stats data from the HN Search API, and
// optional AI topic labels. Any other path (item, user, from, …) redirects to HN itself,
// so the relative links in HN's markup keep working. Stats and topic logic is shared with
// the extension (../../shared/server).

import { classify, cleanStories, PROVIDERS } from '../../shared/server/topics.js';
import { dayRange, fetchStatsDay, fetchStatsHours, isSettled } from '../../shared/server/stats.js';

const HN = 'https://news.ycombinator.com';
const PAGES = new Set(['/', '/news', '/best', '/front', '/stats', '/item']);
const UA = 'HN-Readable/1.0 (personal reader)';

const json = (data, init = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', ...init.headers },
  });

// Runs `build` at most once per `ttl` seconds per colo, keyed by a synthetic URL.
const cached = async (ctx, key, ttl, build) => {
  const cache = caches.default;
  const req = new Request(`https://cache.hn-readable.internal/${key}`);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await build();
  if (res.ok) {
    const copy = new Response(res.clone().body, res);
    copy.headers.set('cache-control', `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(req, copy));
  }
  return res;
};

/* ---------- HN pages ---------- */

const isoDay = (d) => d.toISOString().slice(0, 10);

const hnPage = async (url, ctx) => {
  const path = url.searchParams.get('path');
  if (!['news', 'best', 'front', 'item'].includes(path)) return json({ error: 'unknown page' }, { status: 400 });
  const qs = new URLSearchParams();
  const p = url.searchParams.get('p');
  const day = url.searchParams.get('day');
  const id = url.searchParams.get('id');
  if (path === 'item') {
    if (!/^\d{1,10}$/.test(id || '')) return json({ error: 'bad id' }, { status: 400 });
    qs.set('id', id);
  }
  if (p && /^\d{1,2}$/.test(p)) qs.set('p', p);
  if (path === 'front' && day && /^\d{4}-\d{2}-\d{2}$/.test(day)) qs.set('day', day);

  // Past days are settled; current lists move.
  let ttl = path === 'best' ? 300 : path === 'item' ? 30 : 60;
  if (path === 'front') ttl = day && day < isoDay(new Date(Date.now() - 2 * 864e5)) ? 86400 : 600;

  const target = `${HN}/${path}${qs.size ? `?${qs}` : ''}`;
  return cached(ctx, `page/${path}?${qs}`, ttl, async () => {
    const res = await fetch(target, { headers: { 'user-agent': UA } });
    if (!res.ok) return json({ error: `HN answered ${res.status}` }, { status: 502 });
    return new Response(await res.text(), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  });
};

/* ---------- Stats ---------- */

const stats = async (kind, url, ctx) => {
  const day = url.searchParams.get('day') || '';
  const range = dayRange(day);
  if (!range) return json({ error: 'bad day' }, { status: 400 });
  const ttl = isSettled(range.end) ? 7 * 86400 : 1800;
  return cached(ctx, `stats/${kind}/${day}`, ttl, async () => {
    try {
      const data = kind === 'day' ? await fetchStatsDay(range.start, range.end) : await fetchStatsHours(range.start);
      return json({ t: Date.now(), ...data }, { headers: { 'cache-control': `private, max-age=${Math.min(ttl, 3600)}` } });
    } catch (err) {
      return json({ error: String(err?.message || err) }, { status: 502 });
    }
  });
};

/* ---------- AI topics (optional) ---------- */

// Set AI_PROVIDER (openai | deepseek | anthropic), optionally AI_MODEL, and the AI_API_KEY secret.
const aiConfig = (env) =>
  PROVIDERS.includes(env.AI_PROVIDER) && env.AI_API_KEY ? { provider: env.AI_PROVIDER, key: env.AI_API_KEY, model: env.AI_MODEL } : null;

const topicReq = (id) => new Request(`https://cache.hn-readable.internal/topic/${id}`);

const topics = async (request, env, ctx) => {
  const ai = aiConfig(env);
  if (!ai) return json({ disabled: true, topics: {} });
  const body = await request.json().catch(() => ({}));
  const stories = cleanStories(body.stories);

  // Labels are cached per story id, so a page seen before costs nothing.
  const cache = caches.default;
  const out = {};
  const todo = [];
  await Promise.all(
    stories.map(async (s) => {
      const hit = await cache.match(topicReq(s.id));
      if (hit) out[s.id] = await hit.text();
      else todo.push(s);
    }),
  );
  if (!todo.length) return json({ topics: out });

  try {
    const fresh = await classify(ai, todo);
    for (const [id, c] of Object.entries(fresh)) {
      out[id] = c;
      ctx.waitUntil(cache.put(topicReq(id), new Response(c, { headers: { 'cache-control': 'public, max-age=2592000' } })));
    }
    return json({ topics: out });
  } catch (err) {
    return json({ topics: out, error: String(err?.message || err) });
  }
};

/* ---------- Router ---------- */

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/api/page' && request.method === 'GET') return hnPage(url, ctx);
    if (path === '/api/stats/day' && request.method === 'GET') return stats('day', url, ctx);
    if (path === '/api/stats/hours' && request.method === 'GET') return stats('hours', url, ctx);
    if (path === '/api/topics' && request.method === 'POST') return topics(request, env, ctx);
    if (path.startsWith('/api/')) return json({ error: 'not found' }, { status: 404 });

    if (PAGES.has(path)) return env.ASSETS.fetch(new Request(new URL('/', url), request));

    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) return asset;

    // item, user, from, submit, …: not part of this site, so hand over to HN.
    return Response.redirect(`${HN}${path}${url.search}`, 302);
  },
};

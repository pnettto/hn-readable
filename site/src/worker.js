// HN Readable as a site: serves the static app, proxies the few HN pages it renders
// (fetched logged out, cached at the edge), stats data from the HN Search API, and
// optional AI topic labels. Any other path (item, user, from, …) redirects to HN itself,
// so the relative links in HN's markup keep working.

const HN = 'https://news.ycombinator.com';
const ALGOLIA = 'https://hn.algolia.com/api/v1/search_by_date';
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

/* ---------- Stats (HN Search API) ---------- */

const algolia = async (params) => {
  const res = await fetch(`${ALGOLIA}?${new URLSearchParams(params)}`);
  if (!res.ok) throw new Error(`Algolia HTTP ${res.status}`);
  return res.json();
};

const hostOf = (u) => {
  try {
    return u ? new URL(u).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
};

// One UTC day: story and comment counts plus every story that reached 20 points.
const statsDay = async (start, end) => {
  const range = `created_at_i>=${start},created_at_i<${end}`;
  const [stories, comments, top] = await Promise.all([
    algolia({ tags: 'story', numericFilters: range, hitsPerPage: 0 }),
    algolia({ tags: 'comment', numericFilters: range, hitsPerPage: 0 }),
    algolia({
      tags: 'story',
      numericFilters: `${range},points>=20`,
      hitsPerPage: 1000,
      attributesToRetrieve: 'title,url,author,points,num_comments,created_at_i',
      attributesToHighlight: '_none_',
    }),
  ]);
  return {
    s: stories.nbHits,
    c: comments.nbHits,
    // [id, title, host, author, points, comments, unix time]
    i: top.hits.map((x) => [Number(x.objectID), x.title || '', hostOf(x.url), x.author, x.points || 0, x.num_comments || 0, x.created_at_i]),
  };
};

// 24 story counts and 24 comment counts, one per UTC hour.
const statsHours = async (start) => {
  const counts = (tags) =>
    Promise.all(
      Array.from({ length: 24 }, (_, x) =>
        algolia({ tags, numericFilters: `created_at_i>=${start + x * 3600},created_at_i<${start + (x + 1) * 3600}`, hitsPerPage: 0 }).then((r) => r.nbHits),
      ),
    );
  const [s, c] = await Promise.all([counts('story'), counts('comment')]);
  return { s, c };
};

const stats = async (kind, url, ctx) => {
  const day = url.searchParams.get('day') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return json({ error: 'bad day' }, { status: 400 });
  const start = Date.parse(`${day}T00:00:00Z`) / 1000;
  const end = start + 86400;
  // Points keep moving for a couple of days after posting; older days are close to final.
  const ttl = Date.now() / 1000 - end > 3 * 86400 ? 7 * 86400 : 1800;
  return cached(ctx, `stats/${kind}/${day}`, ttl, async () => {
    try {
      const data = kind === 'day' ? await statsDay(start, end) : await statsHours(start);
      return json({ t: Date.now(), ...data }, { headers: { 'cache-control': `private, max-age=${Math.min(ttl, 3600)}` } });
    } catch (err) {
      return json({ error: String(err?.message || err) }, { status: 502 });
    }
  });
};

/* ---------- AI topics (optional) ---------- */

const TOPICS = [
  ['ai', 'machine learning, LLMs, AI products and research'],
  ['programming', 'languages, tools, libraries, software engineering'],
  ['tech', 'tech companies, gadgets, hardware, the internet, open source projects'],
  ['science', 'physics, biology, space, math, medicine, climate'],
  ['security', 'vulnerabilities, privacy, hacking, surveillance'],
  ['business', 'startups, finance, economics, careers, hiring'],
  ['politics', 'government, law, regulation, policy, world news'],
  ['philosophy', 'ethics, mind, meaning, reflective essays on life and work'],
  ['history', 'past events, people and technology from history'],
  ['culture', 'books, art, music, games, film, society'],
  ['other', 'anything that fits none of the above'],
];
const TOPIC_IDS = new Set(TOPICS.map(([id]) => id));
const DEFAULT_MODELS = { openai: 'gpt-5-nano', deepseek: 'deepseek-chat', anthropic: 'claude-haiku-5-5' };
const CHAT_URLS = {
  openai: 'https://api.openai.com/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
};

const TOPIC_PROMPT = `You sort Hacker News stories into topics. Pick the single best topic for each story from:
${TOPICS.map(([id, hint]) => `- ${id}: ${hint}`).join('\n')}
Each input line is "<id><TAB><title> (<site>)". Reply with only a JSON object mapping every id to a topic id, e.g. {"41234567":"science"}.`;

const aiConfig = (env) => {
  const provider = env.AI_PROVIDER;
  const key = env.AI_API_KEY;
  if (!CHAT_URLS[provider] && provider !== 'anthropic') return null;
  if (!key) return null;
  return { provider, key, model: env.AI_MODEL || DEFAULT_MODELS[provider] };
};

const readJson = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data;
};

const askAi = async ({ provider, key, model }, input) => {
  if (provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        output_config: { effort: 'low' },
        system: TOPIC_PROMPT,
        messages: [{ role: 'user', content: input }],
      }),
    });
    const data = await readJson(res);
    if (data.stop_reason === 'refusal') throw new Error('Request declined by the model');
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  }
  const body = {
    model,
    messages: [
      { role: 'system', content: TOPIC_PROMPT },
      { role: 'user', content: input },
    ],
    response_format: { type: 'json_object' },
  };
  if (/^(gpt-5|o\d)/.test(model)) body.reasoning_effort = 'minimal';
  const res = await fetch(CHAT_URLS[provider], {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  return (await readJson(res)).choices?.[0]?.message?.content || '';
};

const topicReq = (id) => new Request(`https://cache.hn-readable.internal/topic/${id}`);

const topics = async (request, env, ctx) => {
  const ai = aiConfig(env);
  if (!ai) return json({ disabled: true, topics: {} });
  const body = await request.json().catch(() => ({}));
  const stories = (Array.isArray(body.stories) ? body.stories : [])
    .filter((s) => /^\d+$/.test(s?.id) && typeof s.title === 'string')
    .slice(0, 100);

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

  const input = todo.map((s) => `${s.id}\t${s.title.slice(0, 200)}${s.host ? ` (${String(s.host).slice(0, 100)})` : ''}`).join('\n');
  try {
    const text = await askAi(ai, input);
    const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || '{}');
    for (const s of todo) {
      const c = String(parsed[s.id] || '').toLowerCase();
      if (!TOPIC_IDS.has(c)) continue;
      out[s.id] = c;
      ctx.waitUntil(cache.put(topicReq(s.id), new Response(c, { headers: { 'cache-control': 'public, max-age=2592000' } })));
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

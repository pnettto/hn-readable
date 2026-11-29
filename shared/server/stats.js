// Stats data from the HN Search API (Algolia), one UTC day at a time. Pure fetch logic:
// the extension caches results in chrome.storage, the web version in Cloudflare's cache.
const ALGOLIA = 'https://hn.algolia.com/api/v1/search_by_date';

const algolia = async (params) => {
  const res = await fetch(`${ALGOLIA}?${new URLSearchParams(params)}`, { credentials: 'omit' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const hostOf = (url) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
};

// `day` is YYYY-MM-DD. Returns { start, end } in unix seconds, or null if malformed.
export const dayRange = (day) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return null;
  const start = Date.parse(`${day}T00:00:00Z`) / 1000;
  return { start, end: start + 86400 };
};

// Points keep moving for a couple of days after posting; older days are close to final.
export const isSettled = (end) => Date.now() / 1000 - end > 3 * 86400;

// Story and comment counts plus every story that reached 20 points.
export const fetchStatsDay = async (start, end) => {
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
export const fetchStatsHours = async (start) => {
  const counts = (tags) =>
    Promise.all(
      Array.from({ length: 24 }, (_, x) =>
        algolia({ tags, numericFilters: `created_at_i>=${start + x * 3600},created_at_i<${start + (x + 1) * 3600}`, hitsPerPage: 0 }).then((r) => r.nbHits),
      ),
    );
  const [s, c] = await Promise.all([counts('story'), counts('comment')]);
  return { s, c };
};

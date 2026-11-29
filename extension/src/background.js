// Runs as an ES module (see manifest). Stats and topic logic is shared with the web version.
import { classify, cleanStories, PROVIDERS } from '../shared/server/topics.js';
import { dayRange, fetchStatsDay, fetchStatsHours, isSettled } from '../shared/server/stats.js';

// HN's CSP only allows images from its own origin, so the content script can't load
// favicons directly. We fetch them here and hand back base64 bytes, which the page
// paints into a <canvas> (not subject to img-src).
const TTL = 14 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 64 * 1024;

const toBase64 = (buf) => {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

const fetchIcon = async (host) => {
  try {
    const res = await fetch(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`, { credentials: 'omit' });
    if (!res.ok) return '';
    const buf = await res.arrayBuffer();
    return buf.byteLength && buf.byteLength < MAX_BYTES ? toBase64(buf) : '';
  } catch {
    return '';
  }
};

const getIcons = async (hosts) => {
  hosts = [...new Set(hosts)].filter((h) => /^[a-z0-9.-]+$/i.test(h)).slice(0, 100);
  const cached = await chrome.storage.local.get(hosts.map((h) => `fav:${h}`));
  const out = {};
  const fresh = {};
  await Promise.all(
    hosts.map(async (host) => {
      const c = cached[`fav:${host}`];
      if (c && Date.now() - c.t < TTL) {
        out[host] = c.d;
        return;
      }
      out[host] = await fetchIcon(host);
      fresh[`fav:${host}`] = { d: out[host], t: Date.now() };
    }),
  );
  if (Object.keys(fresh).length) await chrome.storage.local.set(fresh);
  return out;
};

// Topic labels. All uncached stories of a page go in one request, and results are cached
// per story id (topic:<id>), so a page that was seen before costs nothing.
const getTopics = async (stories) => {
  const { ai } = await chrome.storage.local.get('ai');
  const provider = ai?.provider;
  const key = ai?.keys?.[provider]?.trim();
  if (!PROVIDERS.includes(provider) || !key) return { topics: {}, disabled: true };

  stories = cleanStories(stories);
  const cached = await chrome.storage.local.get(stories.map((s) => `topic:${s.id}`));
  const topics = {};
  const todo = [];
  for (const s of stories) {
    const c = cached[`topic:${s.id}`];
    if (c) topics[s.id] = c.c;
    else todo.push(s);
  }
  if (!todo.length) return { topics };

  try {
    const fresh = await classify({ provider, key, model: ai.models?.[provider] }, todo);
    Object.assign(topics, fresh);
    const save = Object.fromEntries(Object.entries(fresh).map(([id, c]) => [`topic:${id}`, { c, t: Date.now() }]));
    if (Object.keys(save).length) await chrome.storage.local.set(save);
    return { topics };
  } catch (err) {
    return { topics, error: String(err?.message || err) };
  }
};

// Stats page: one UTC day of activity, cached as stats:<day> (and stats:<day>:h for hourly counts).
const cachedDay = async (day, suffix, build) => {
  const range = dayRange(day);
  if (!range) throw new Error('bad day');
  const key = `stats:${day}${suffix}`;
  const { [key]: cached } = await chrome.storage.local.get(key);
  const ttl = isSettled(range.end) ? 24 * 3600e3 : 30 * 60e3;
  if (cached && Date.now() - cached.t < ttl) return cached;
  const out = { t: Date.now(), ...(await build(range.start, range.end)) };
  await chrome.storage.local.set({ [key]: out });
  return out;
};

const getStatsDay = (day) => cachedDay(day, '', fetchStatsDay);
const getStatsHours = (day) => cachedDay(day, ':h', fetchStatsHours);

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'favicons' && Array.isArray(msg.hosts)) {
    getIcons(msg.hosts).then(sendResponse, () => sendResponse({}));
    return true;
  }
  if (msg?.type === 'topics' && Array.isArray(msg.stories)) {
    getTopics(msg.stories).then(sendResponse, (err) => sendResponse({ topics: {}, error: String(err) }));
    return true;
  }
  if (msg?.type === 'statsDay' || msg?.type === 'statsHours') {
    (msg.type === 'statsDay' ? getStatsDay : getStatsHours)(msg.day).then(sendResponse, (err) => sendResponse({ error: String(err?.message || err) }));
    return true;
  }
  return false;
});

// Web platform: read-only (no HN login), dark only, Top/Best/Past plus threads and Stats.
// Data comes from this site's Worker (/api/*); history lives in localStorage.
(() => {
  const HNX = globalThis.HNX;
  const PREFIX = 'hnx:';

  // The same get/set/remove shape as chrome.storage.local, over localStorage.
  const local = {
    async get(keys) {
      const out = {};
      const list = keys ?? Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length));
      for (const k of list) {
        const v = localStorage.getItem(PREFIX + k);
        if (v != null) {
          try {
            out[k] = JSON.parse(v);
          } catch {}
        }
      }
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) localStorage.setItem(PREFIX + k, JSON.stringify(v));
    },
    async remove(keys) {
      for (const k of keys) localStorage.removeItem(PREFIX + k);
    },
  };

  const getJson = async (url, init) => {
    try {
      const res = await fetch(url, init);
      return await res.json();
    } catch {
      return null;
    }
  };

  const request = (msg) => {
    if (msg.type === 'statsDay' || msg.type === 'statsHours') {
      return getJson(`/api/stats/${msg.type === 'statsHours' ? 'hours' : 'day'}?day=${encodeURIComponent(msg.day)}`);
    }
    if (msg.type === 'topics') {
      return getJson('/api/topics', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stories: msg.stories }) });
    }
    return Promise.resolve(null);
  };

  // No page CSP here, so favicons are plain images; the monogram stays if one fails.
  const loadFavicons = () => {
    for (const el of HNX.$$('.hnx-favicon[data-host]:not(.hnx-fav-done)')) {
      el.classList.add('hnx-fav-done');
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        if (img.naturalWidth > 1) {
          el.replaceChildren(img);
          el.classList.add('hnx-fav-img');
        }
      };
      img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(el.dataset.host)}.ico`;
    }
  };

  HNX.platform = {
    name: 'web',
    login: false,
    themes: false,
    nav: ['news', 'best', 'front'],
    storage: () => {
      try {
        return localStorage && local;
      } catch {
        return null;
      }
    },
    request,
    loadFavicons,
  };

  HNX.settings = { ...HNX.DEFAULTS, theme: 'dark' };
})();

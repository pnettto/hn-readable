// Per-item reading history, kept in localStorage:
//   { [id]: { l: link opened (ms), t: last thread visit (ms), c: comment count at visit,
//             m: highest comment id seen, x: collapsed comment ids } }
// HN ids are monotonic, so "id > m" means the comment is new since the last visit.
(() => {
  const HNX = globalThis.HNX;
  const KEY = 'hnx:seen';
  const MAX_ENTRIES = 5000;

  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '{}');
    } catch {
      return {};
    }
  };

  HNX.store = {
    async getMany(ids) {
      const all = read();
      const out = {};
      for (const id of ids) if (all[id]) out[id] = all[id];
      return out;
    },

    async get(id) {
      return read()[id] || null;
    },

    async patch(id, partial) {
      const all = read();
      all[id] = { ...all[id], ...partial };
      const ids = Object.keys(all);
      if (ids.length > MAX_ENTRIES) {
        const last = (e) => Math.max(e.t || 0, e.l || 0);
        ids.sort((a, b) => last(all[a]) - last(all[b]));
        for (const old of ids.slice(0, ids.length - MAX_ENTRIES * 0.8)) delete all[old];
      }
      try {
        localStorage.setItem(KEY, JSON.stringify(all));
      } catch {}
    },
  };
})();

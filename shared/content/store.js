// Per-item reading history, kept locally:
//   s:<id> = { t: last visit (ms), c: comment count at visit, m: highest comment id seen,
//              l: link opened (ms), x: collapsed comment ids }
// HN ids are monotonic, so "id > m" means the comment is new since the last visit.
// Storage comes from HNX.platform.storage (chrome.storage.local or localStorage).
(() => {
  const HNX = globalThis.HNX;
  const MAX_ENTRIES = 5000;
  const key = (id) => `s:${id}`;
  const area = () => HNX.platform.storage();

  HNX.store = {
    async getMany(ids) {
      const out = {};
      const s = area();
      if (!s || !ids.length) return out;
      try {
        const res = await s.get(ids.map(key));
        for (const id of ids) if (res[key(id)]) out[id] = res[key(id)];
      } catch {}
      return out;
    },

    async get(id) {
      return (await this.getMany([id]))[id] || null;
    },

    async patch(id, partial) {
      const s = area();
      if (!s) return;
      try {
        const prev = (await this.get(id)) || {};
        await s.set({ [key(id)]: { ...prev, ...partial } });
      } catch {}
      if (Math.random() < 0.03) this.prune();
    },

    async prune() {
      const s = area();
      if (!s) return;
      try {
        const all = await s.get(null);
        const stale = Object.entries(all).filter(([k, v]) => /^(fav|topic|stats):/.test(k) && Date.now() - v.t > 30 * 864e5);
        if (stale.length) await s.remove(stale.map(([k]) => k));
        const entries = Object.entries(all).filter(([k]) => k.startsWith('s:'));
        if (entries.length <= MAX_ENTRIES) return;
        const last = (v) => Math.max(v.t || 0, v.l || 0);
        entries.sort((a, b) => last(a[1]) - last(b[1]));
        await s.remove(entries.slice(0, entries.length - MAX_ENTRIES * 0.8).map(([k]) => k));
      } catch {}
    },
  };
})();

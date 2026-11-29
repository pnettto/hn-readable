// Extension settings storage (chrome.storage.sync), shared by the content scripts and the popup.
// Defaults and applyPrefs live in shared/config.js.
(() => {
  const HNX = (globalThis.HNX = globalThis.HNX || {});

  const CACHE_KEY = 'hnx:prefs';

  HNX.loadSettings = () =>
    new Promise((resolve) => {
      try {
        chrome.storage.sync.get(HNX.DEFAULTS, (s) => resolve({ ...HNX.DEFAULTS, ...s }));
      } catch {
        resolve({ ...HNX.DEFAULTS });
      }
    });

  HNX.saveSettings = (patch) =>
    new Promise((resolve) => {
      try {
        chrome.storage.sync.set(patch, resolve);
      } catch {
        resolve();
      }
    });

  HNX.readCachedPrefs = () => {
    try {
      return { ...HNX.DEFAULTS, ...JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') };
    } catch {
      return { ...HNX.DEFAULTS };
    }
  };

  HNX.writeCachedPrefs = (s) => {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(s));
    } catch {}
  };
})();

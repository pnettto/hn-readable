// Extension platform: runs logged in on news.ycombinator.com, data via the background worker.
(() => {
  const HNX = globalThis.HNX;

  // chrome.storage.local, or null once the extension was reloaded and this page is stale.
  const storage = () => {
    try {
      return chrome.runtime?.id ? chrome.storage.local : null;
    } catch {
      return null;
    }
  };

  const request = async (msg) => {
    try {
      return await chrome.runtime.sendMessage(msg);
    } catch {
      return null;
    }
  };

  // HN's CSP blocks third-party images, so the background worker fetches the bytes and we
  // paint them into a <canvas> (not subject to img-src).
  const loadFavicons = async () => {
    const els = HNX.$$('.hnx-favicon[data-host]:not(.hnx-fav-done)');
    const hosts = [...new Set(els.map((el) => el.dataset.host))];
    if (!hosts.length) return;
    const icons = await request({ type: 'favicons', hosts });
    if (!icons) return;
    const bitmaps = {};
    await Promise.all(
      hosts.map(async (host) => {
        if (!icons[host]) return;
        try {
          const bytes = Uint8Array.from(atob(icons[host]), (c) => c.charCodeAt(0));
          bitmaps[host] = await createImageBitmap(new Blob([bytes]));
        } catch {}
      }),
    );
    for (const el of els) {
      el.classList.add('hnx-fav-done');
      const bmp = bitmaps[el.dataset.host];
      if (!bmp) continue;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 32;
      const g = canvas.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, 0, 0, 32, 32);
      el.replaceChildren(canvas);
      el.classList.add('hnx-fav-img');
    }
  };

  HNX.platform = {
    name: 'extension',
    login: true, // votes, replies, hide, collapse sync
    themes: true,
    nav: null, // all sections
    storage,
    request,
    loadFavicons,
  };
})();

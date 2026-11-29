// Page detection and rendering for the site: Top, Best, Past, threads and Stats.
(async () => {
  const HNX = globalThis.HNX;
  const root = document.documentElement;
  const { h } = HNX;
  const path = location.pathname;
  const OPS = { '/best': 'best', '/front': 'front', '/stats': 'stats', '/item': 'item' };
  const op = OPS[path] || 'news';
  HNX.isStats = op === 'stats';
  HNX.applyPrefs(HNX.settings);

  const header = { nav: [], user: null, op };
  HNX.header = header;
  const { app, main } = HNX.buildShell(header);
  document.body.prepend(app);
  root.classList.add('hnx-built');
  root.classList.remove('hnx-loading');

  let mode = null;
  try {
    if (HNX.isStats) {
      mode = await HNX.renderStats({ main, header });
    } else {
      const q = new URLSearchParams(location.search);
      const api = new URLSearchParams({ path: op });
      if (q.get('p')) api.set('p', q.get('p'));
      if (q.get('day')) api.set('day', q.get('day'));
      if (q.get('id')) api.set('id', q.get('id'));
      main.append(h('div', { class: 'hnx-site-status' }, 'Loading…'));
      const res = await fetch(`/api/page?${api}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const bigbox = doc.getElementById('bigbox')?.querySelector(':scope > td');
      if (!bigbox) throw new Error('unexpected page');
      main.replaceChildren();
      if (op === 'item') {
        if (!bigbox.querySelector('table.fatitem')) throw new Error('no such item');
        mode = await HNX.renderItem({ main, header, bigbox });
        if (mode === 'comments') root.classList.add('hnx-page-comments');
      } else {
        document.title = `${{ news: 'Top', best: 'Best', front: 'Past' }[op]} | HN Readable`;
        mode = await HNX.renderList({ main, header, bigbox });
      }
    }
  } catch (err) {
    console.error('[HN Readable]', err);
    main.replaceChildren(
      h('div', { class: 'hnx-site-status' }, 'Could not load this page. ',
        h('a', { href: `https://news.ycombinator.com${path === '/' ? '/news' : path}${location.search}` }, 'Open it on Hacker News')),
    );
  }
  if (mode) HNX.keys.init(mode);
  HNX.loadFavicons();

  // Honour #<comment-id> deep links now that the ids live on our elements.
  const hash = decodeURIComponent(location.hash.slice(1));
  const target = hash ? document.getElementById(hash) : null;
  if (target?.classList.contains('hnx-comment')) requestAnimationFrame(() => HNX.keys.gotoComment(target));
  else if (target) target.scrollIntoView();
})();

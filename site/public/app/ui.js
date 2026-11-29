(() => {
  const HNX = globalThis.HNX;
  const { h, icon } = HNX;

  const NAV = [
    { href: '/news', text: 'Top', ops: ['news', ''] },
    { href: '/best', text: 'Best', ops: ['best'] },
    { href: '/front', text: 'Past', ops: ['front'] },
  ];

  HNX.openTarget = () => (HNX.settings.newTab ? '_blank' : null);

  /* ---------- Shell ---------- */

  HNX.buildShell = (header) => {
    const op = header.op;
    const navItems = NAV.map((n) => ({ ...n, active: n.ops.includes(op) && !HNX.isStats }));

    const search = h(
      'form',
      { class: 'hnx-search', action: 'https://hn.algolia.com/', method: 'get', role: 'search' },
      icon('search'),
      h('input', { type: 'search', name: 'q', placeholder: 'Search', 'aria-label': 'Search Hacker News', autocomplete: 'off', spellcheck: 'false' }),
      h('kbd', { class: 'hnx-kbd' }, '/'),
    );

    const progress = h('div', { class: 'hnx-progress', 'aria-hidden': 'true' }, h('span'));

    const topbar = h(
      'header',
      { class: 'hnx-topbar' },
      h(
        'div',
        { class: 'hnx-topbar-inner' },
        h('a', { class: 'hnx-brand', href: '/news', title: 'Top stories' }, icon('logo', 'hnx-logo'), h('span', { class: 'hnx-brand-text' }, 'Hacker News')),
        h('nav', { class: 'hnx-nav', 'aria-label': 'Sections' },
          navItems.map((n) => h('a', { href: n.href, class: n.active ? 'hnx-active' : null, 'aria-current': n.active ? 'page' : null }, n.text)),
        ),
        h('div', { class: 'hnx-top-actions' },
          search,
          h('a', { class: 'hnx-iconbtn hnx-search-mobile', href: 'https://hn.algolia.com/', title: 'Search', 'aria-label': 'Search' }, icon('search')),
          h('a', { class: `hnx-iconbtn${HNX.isStats ? ' hnx-active' : ''}`, href: '/stats', title: 'Last 30 days', 'aria-label': 'Stats for the last 30 days', 'aria-current': HNX.isStats ? 'page' : null }, icon('chart')),
          h('button', { class: 'hnx-iconbtn hnx-help-btn', type: 'button', title: 'Keyboard shortcuts (?)', 'aria-label': 'Keyboard shortcuts', onclick: () => HNX.toggleHelp() }, icon('keyboard')),
        ),
      ),
      progress,
    );

    const main = h('main', { class: 'hnx-main', id: 'hnx-main' });

    const footer = h(
      'footer',
      { class: 'hnx-footer' },
      h('nav', { class: 'hnx-footer-links' },
        h('a', { href: 'https://news.ycombinator.com/' }, 'Hacker News'),
        h('a', { href: 'https://news.ycombinator.com/newsguidelines.html' }, 'Guidelines'),
        h('a', { href: 'https://news.ycombinator.com/newsfaq.html' }, 'FAQ'),
      ),
      h('p', { class: 'hnx-footer-note' }, 'HN Readable (unofficial, not affiliated with HN) · press ', h('kbd', { class: 'hnx-kbd' }, '?'), ' for shortcuts'),
    );

    const toTop = h(
      'button',
      { class: 'hnx-totop', type: 'button', title: 'Back to top', 'aria-label': 'Back to top', onclick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
      icon('top'),
    );

    const app = h('div', { class: 'hnx-app' }, h('a', { class: 'hnx-skip', href: '#hnx-main' }, 'Skip to content'), topbar, main, footer, toTop);

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const max = document.documentElement.scrollHeight - innerHeight;
        progress.firstChild.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
        topbar.classList.toggle('hnx-scrolled', scrollY > 4);
        toTop.classList.toggle('hnx-show', scrollY > innerHeight * 1.5);
      });
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    return { app, main, topbar };
  };

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* ---------- Score ---------- */

  // Read-only: there is no HN login here, so stories show their points without vote arrows.
  HNX.voteControl = (item, { layout = 'stack' } = {}) => {
    const scoreEl = item.score != null ? h('span', { class: 'hnx-score', title: `${item.score} points` }, HNX.compactNumber(item.score)) : null;
    const el = h('div', { class: `hnx-vote hnx-vote-${layout}` }, scoreEl);
    if (!scoreEl) el.classList.add('hnx-vote-empty');
    return { el, vote: () => {} };
  };

  /* ---------- Help overlay ---------- */

  const SHORTCUTS = {
    Everywhere: [['?', 'Show / hide this help'], ['/', 'Search'], ['Esc', 'Close / clear focus']],
    'Story lists': [['j  k', 'Next / previous story'], ['o  ↵', 'Open link'], ['c', 'Open comments on HN'], ['n', 'Next page'], ['[  ]', 'Previous / next day (Past)']],
    Comments: [
      ['j  k', 'Next / previous comment'],
      ['J  K', 'Next / previous sibling'],
      ['p', 'Go to parent'],
      ['x  ↵', 'Collapse / expand'],
      ['n', 'Next new comment'],
      ['r', 'Reply on HN'],
      ['o', 'Open story link'],
      ['T', 'Toggle top-level only'],
    ],
  };

  HNX.toggleHelp = (force) => {
    let dlg = document.querySelector('.hnx-help');
    if (!dlg) {
      dlg = h(
        'div',
        { class: 'hnx-help', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Keyboard shortcuts', onclick: (e) => e.target === dlg && HNX.toggleHelp(false) },
        h(
          'div',
          { class: 'hnx-help-card' },
          h('div', { class: 'hnx-help-head' }, h('h2', null, 'Keyboard shortcuts'), h('button', { class: 'hnx-iconbtn', type: 'button', 'aria-label': 'Close', onclick: () => HNX.toggleHelp(false) }, '✕')),
          h(
            'div',
            { class: 'hnx-help-grid' },
            Object.entries(SHORTCUTS).map(([group, rows]) =>
              h('section', null, h('h3', null, group), h('dl', null, rows.map(([k, d]) => [h('dt', null, k.split('  ').map((x) => h('kbd', { class: 'hnx-kbd' }, x))), h('dd', null, d)]))),
            ),
          ),
        ),
      );
      document.body.append(dlg);
    }
    const open = force ?? !dlg.classList.contains('hnx-show');
    dlg.classList.toggle('hnx-show', open);
  };

  /* ---------- Small pieces ---------- */

  HNX.userLink = (item, { op, me } = {}) =>
    h(
      'a',
      { class: `hnx-user${item.newUser ? ' hnx-newuser' : ''}`, href: item.userHref, title: item.newUser ? 'New account' : null },
      item.user,
      op && h('span', { class: 'hnx-badge hnx-badge-op', title: 'Original poster' }, 'OP'),
      me && h('span', { class: 'hnx-badge hnx-badge-me' }, 'you'),
    );

  // A coloured monogram first; HNX.loadFavicons() swaps in the real icon when it arrives.
  HNX.favicon = (host) => {
    if (!host) return null;
    let hash = 0;
    for (const ch of host) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
    return h('span', { class: 'hnx-favicon', 'aria-hidden': 'true', dataset: { host }, style: `--hue: ${Math.abs(hash) % 360}` }, host.charAt(0).toUpperCase());
  };

  // No page CSP here, so favicons are plain images; the monogram stays if one fails.
  HNX.loadFavicons = () => {
    if (!HNX.settings.favicons) return;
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

  // "Show HN: Foo (2019) [pdf]" -> chips + clean title
  HNX.splitTitle = (title) => {
    const chips = [];
    let t = title;
    const pre = t.match(/^(Ask|Show|Tell|Launch) HN\s*[:–-]\s*/i);
    if (pre) {
      chips.push({ text: `${cap(pre[1].toLowerCase())} HN`, kind: pre[1].toLowerCase() });
      t = t.slice(pre[0].length);
    }
    for (let guard = 0; guard < 3; guard++) {
      const m = t.match(/\s*(\[(pdf|video|audio|slides|flagged|dupe|dead)\]|\((\d{4})\))\s*$/i);
      if (!m) break;
      chips.push({ text: m[2] ? m[2].toLowerCase() : m[3], kind: m[2] ? 'media' : 'year' });
      t = t.slice(0, m.index);
    }
    if (/\(YC [A-Z]\d{2}\) is hiring/i.test(t)) chips.push({ text: 'Hiring', kind: 'job' });
    return { title: t, chips };
  };

  HNX.chip = (c) => h('span', { class: `hnx-chip hnx-chip-${c.kind}` }, c.text);
})();

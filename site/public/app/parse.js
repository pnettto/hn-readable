// Reads HN's table-based story lists and threads (fetched logged out) into plain objects.
// Comment text *nodes* are referenced so renderers can move them.
(() => {
  const HNX = globalThis.HNX;
  const { $, $$ } = HNX;

  // Links to pages this site renders stay local; everything else (item, user, from, …) goes to HN.
  const OURS = /^\/?(news|best|front|stats|item)?(\?|$)/;
  const href = (a) => {
    const v = a ? a.getAttribute('href') : null;
    if (!v || /^[a-z]+:/i.test(v) || v.startsWith('#') || OURS.test(v)) return v;
    return new URL(v, 'https://news.ycombinator.com/').href;
  };
  // Logged-out pages drop the .hnuser class, so fall back to the profile link.
  const userLink = (scope) => (scope ? $('.hnuser', scope) || $('a[href^="user?id="]', scope) : null);
  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const int = (s) => {
    const n = parseInt(String(s).replace(/[^\d-]/g, ''), 10);
    return Number.isNaN(n) ? null : n;
  };

  HNX.parse = {
    stories(scope = document) {
      return $$('tr.athing', scope)
        .filter((tr) => $('.titleline', tr))
        .map((tr) => {
          const id = tr.id;
          const titleA = $('.titleline > a', tr);
          const subRow = tr.nextElementSibling;
          const sub = subRow ? $('.subtext', subRow) : null;
          const links = sub ? $$('a', sub) : [];
          const userA = userLink(sub);
          const age = sub ? $('.age', sub) : null;
          const commentsA = [...links]
            .reverse()
            .find((a) => /^item\?id=/.test(a.getAttribute('href') || '') && /comment|discuss/i.test(a.textContent));
          const commentsText = text(commentsA);

          let host = '';
          try {
            const u = new URL(titleA.href);
            if (u.hostname !== location.hostname) host = u.hostname.replace(/^www\./, '');
          } catch {}

          return {
            id,
            kind: 'story',
            rank: int(text($('.rank', tr))),
            title: text(titleA),
            url: href(titleA),
            host,
            site: text($('.sitestr', tr)),
            siteHref: href($('.sitebit a', tr)),
            score: int(text(sub && $('.score', sub))),
            user: text(userA),
            userHref: href(userA),
            newUser: !!(userA && $('font', userA)),
            date: HNX.parseAge(age && age.getAttribute('title')),
            ageText: text(age),
            itemHref: href(commentsA) || href(age && $('a', age)) || `/item?id=${id}`,
            comments: commentsA ? (/discuss/i.test(commentsText) ? 0 : int(commentsText)) : null,
            actions: [],
            isJob: !userA && !(sub && $('.score', sub)),
            dead: /\[(dead|flagged)\]/i.test(text(tr)),
          };
        });
    },

    comments(scope = document) {
      if (!scope) return [];
      return $$('tr.athing', scope)
        .filter((tr) => $('.comhead', tr) && !$('.titleline', tr))
        .map((tr) => {
          const id = tr.id;
          const ind = $('td.ind', tr);
          let depth = int(ind && ind.getAttribute('indent'));
          if (depth == null) {
            const w = int(ind && $('img', ind) && $('img', ind).getAttribute('width'));
            depth = w == null ? 0 : Math.round(w / 40);
          }
          const head = $('.comhead', tr);
          const userA = userLink(head);
          const age = $('.age', head);
          const textEl = $('.commtext', tr);
          const navLinks = $$('.navs a', head);
          const onStory = $('.onstory a', head);
          const fade = textEl ? [...textEl.classList].find((c) => /^c[0-9a-f]{2}$/.test(c)) : null;
          const headText = text(head);
          const bodyText = text($('.comment', tr));

          return {
            id,
            kind: 'comment',
            depth,
            user: text(userA),
            userHref: href(userA),
            newUser: !!(userA && $('font', userA)),
            date: HNX.parseAge(age && age.getAttribute('title')),
            ageText: text(age),
            permalink: href(age && $('a', age)) || `/item?id=${id}`,
            textEl,
            fade: fade ? parseInt(fade.slice(1), 16) / 0xdd : 0,
            deleted: !textEl ? bodyText || '[deleted]' : null,
            dead: /\[(dead|flagged)\]/i.test(headText),
            // Replying needs an HN account, so this opens HN's own reply page.
            replyHref: href($('.reply a[href^="reply"]', tr)),
            parentHref: href(navLinks.find((a) => text(a) === 'parent')),
            contextHref: href(navLinks.find((a) => text(a) === 'context')),
            onStory: onStory ? { title: onStory.getAttribute('title') || text(onStory), href: href(onStory) } : null,
          };
        });
    },

    moreLink(scope = document) {
      return href($('a.morelink', scope));
    },
  };
})();

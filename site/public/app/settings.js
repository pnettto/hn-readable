// Fixed preferences for the site: dark theme only, no settings UI.
(() => {
  const HNX = (globalThis.HNX = globalThis.HNX || {});

  HNX.DEFAULTS = Object.freeze({
    theme: 'dark',
    font: 'sans', // sans | serif
    fontSize: 16, // px, 14–20
    width: 'medium', // narrow | medium | wide
    accent: '#ff6600',
    favicons: true,
    newTab: false,
    dimRead: true,
    highlightNew: true,
    keyboard: true,
  });

  HNX.WIDTHS = { narrow: '680px', medium: '780px', wide: '960px' };
  HNX.TOPICS = [
    { id: 'ai', label: 'AI' },
    { id: 'programming', label: 'Programming' },
    { id: 'tech', label: 'Tech' },
    { id: 'science', label: 'Science' },
    { id: 'security', label: 'Security' },
    { id: 'business', label: 'Business' },
    { id: 'politics', label: 'Politics' },
    { id: 'philosophy', label: 'Philosophy' },
    { id: 'history', label: 'History' },
    { id: 'culture', label: 'Culture' },
    { id: 'other', label: 'Other' },
  ];

  HNX.settings = { ...HNX.DEFAULTS };

  HNX.applyPrefs = (s, root = document.documentElement) => {
    root.dataset.hnxTheme = s.theme;
    root.dataset.hnxFont = s.font;
    root.style.setProperty('--hnx-font-size', `${s.fontSize}px`);
    root.style.setProperty('--hnx-width', HNX.WIDTHS[s.width] || HNX.WIDTHS.medium);
    root.style.setProperty('--hnx-accent', s.accent);
    root.classList.toggle('hnx-no-favicons', !s.favicons);
    root.classList.toggle('hnx-no-dim', !s.dimRead);
  };
})();

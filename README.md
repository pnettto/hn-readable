# HN Readable

A Chrome extension that changes the layout of Hacker News. It works on top of the existing site, so voting, replying, hiding, favouriting and logging in still use HN's own pages and endpoints.

There is also a read-only **web version** (Top, Best, Past, threads and Stats, dark only) that runs as a Cloudflare Worker; see [Web version](#web-version).

Not affiliated with, endorsed by, or connected to Hacker News or Y Combinator.

![Story list](docs/stories-light.png)

| Thread | Dark theme |
| --- | --- |
| ![Thread](docs/thread-light.png) | ![Dark thread](docs/thread-dark.png) |

## Features

**Layout**
- Single column with a selectable width (S / M / L)
- Light, dark, sepia, or system theme
- Sans or serif text, 14–20 px, and a choice of accent colour
- Lines starting with `>` render as block quotes; code blocks use a monospace font

**Threads**
- Collapsible comments, by clicking the thread line or the comment header
- Comments added since the last visit to a thread are marked
- Threads open showing top-level comments only (toggle with `T` or the toolbar button)
- Inline reply form
- `OP` and `you` labels

**Story lists**
- Site favicons and labels for Ask / Show / Launch / Tell HN
- Opened stories are dimmed
- Upvote and hide without a page reload

**AI topics (optional)**
- Add an OpenAI, DeepSeek or Claude API key in the popup to label stories on the Best page by topic (AI, Programming, Tech, Science, Security, Business, Politics, Philosophy, History, Culture)
- A row of topic chips above the list filters it; clicking a story's topic label does the same
- Each page is one request with titles and sites only, using a small model by default (`gpt-5-nano`, `deepseek-chat`, `claude-haiku-5-5`; the model can be changed). Labels are cached per story, so revisiting a page makes no request

**Past front pages**
- The Past tab has a date heading, previous/next day arrows, a row of nearby days and a calendar to pick any date back to 2007

**Stats**
- The chart button in the top bar opens `/stats`, a look at the last 30, 15 or 7 days, the last full day (`?days=`), or a custom range of 1 to 90 days picked from quick ranges or a calendar (`?from=YYYY-MM-DD&to=YYYY-MM-DD`, UTC): totals, a daily chart (hourly for one day) of comments, stories and 100-point stories, top stories, the longest threads and most heated debates, top sites and submitters, a heatmap of when popular stories were posted, the most common title words, the best Show HN and Ask HN posts, and a few oddities
- Data comes from the [HN Search API](https://hn.algolia.com/api) (Algolia), fetched one UTC day at a time by the background worker and cached locally

**Keyboard** (press `?` on any page)

| Key | Lists | Comments |
| --- | --- | --- |
| `j` / `k` | next / previous story | next / previous comment |
| `J` / `K` | — | next / previous sibling |
| `o` / `Enter` | open link | `o` opens the story link |
| `c` | open comments | — |
| `x` / `Enter` | — | collapse / expand |
| `p` | — | go to parent |
| `n` | next page | next new comment |
| `[` / `]` | previous / next day (Past) | — |
| `u` | upvote | upvote |
| `r` | — | reply |
| `T` | — | toggle top-level only |
| `/` `t` `?` | search · cycle theme · help | |

Settings are in the toolbar popup.

<img src="docs/popup.png" width="300" alt="Settings popup">

## Install (unpacked)

1. Clone this repo and run `npm run build` (copies `shared/` into `extension/`).
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.
4. Open [news.ycombinator.com](https://news.ycombinator.com).

It should also work in other Chromium-based browsers.

## How it works

HN serves table-based HTML. The content scripts parse it into plain objects, build a new interface from them, and remove the original layout. Comment HTML is moved over as-is rather than re-parsed. Actions call the same endpoints HN's own `hn.js` uses.

The repo holds two targets that share most of their code:

```
shared/                 used by both targets
  config.js             defaults, topic list, apply prefs to <html>
  content/              parsing and rendering (lists, threads, stats, keyboard), skin.css
  server/               stats (HN Search API) and AI topic requests
extension/              the Chrome extension (manifest.json, icons, src/)
  src/background.js     favicon fetcher (HN's CSP blocks third-party images), topics and stats with caching
  src/settings.js       settings in chrome.storage.sync
  src/content/          early.js (document_start), platform.js, main.js (page detection, fallback)
  src/popup/            settings UI
web/                    the Cloudflare Worker version
  src/worker.js         serves public/, proxies HN pages, stats and topics, redirects other paths to HN
  public/               index.html, site.css, app/platform.js, app/main.js
scripts/build.mjs       copies shared/ into extension/shared and web/public/shared
tests/                  parser checks on saved HN pages, Worker routing checks
```

Each target has a small `platform.js` that tells the shared code what it can do (log in and vote, switch themes, which sections exist) and how to store history, fetch data and load favicons. Shared code asks `HNX.platform` instead of calling `chrome.*` or `fetch('/api/…')` directly.

Pages without a custom layout (profiles, submit, login, FAQ) keep HN's markup with the theme applied. If rendering throws an error, the page reloads once without the extension. The extension can also be turned off from the popup.

## Privacy

Read history (which threads were opened and when) is stored in `chrome.storage.local` and never leaves the browser. The only external requests are for site favicons, fetched through DuckDuckGo's icon service (these can be turned off in the popup), and, when the Stats page is opened, public story and comment counts from the HN Search API.

If AI topics are turned on, the API key is kept in `chrome.storage.local` (never synced, not readable by HN's page scripts), and story titles and sites from the Best pages you open are sent to the chosen provider.

## Web version

A personal, read-only reader at the Worker's domain (configured in `web/wrangler.jsonc`). It fetches HN's pages logged out and caches them briefly at the edge; there is no HN login, so voting, replying, commenting and profiles open on news.ycombinator.com. Reading history stays in the browser's `localStorage`.

```sh
npm --prefix web install
npm run deploy                 # builds, then wrangler deploy
```

Optional topic labels on Best: set `AI_PROVIDER` (`openai`, `deepseek` or `anthropic`) and optionally `AI_MODEL` as Worker vars, and the key with `npx wrangler secret put AI_API_KEY` (from `web/`). Put the site behind Cloudflare Access if you do, so nobody else can spend the key.

## Development

Edit shared code in `shared/`, target-specific code in `extension/` or `web/`. Never edit `extension/shared/` or `web/public/shared/`: they are build output and not committed.

```sh
npm install                    # test dependency (linkedom)
npm run watch                  # copy shared/ on every change while developing
npm test                       # build, then parser and Worker routing tests
python3 scripts/make_icons.py  # regenerate extension icons
npm run package                # build and zip the extension
```

After editing, reload the extension in `chrome://extensions` and refresh HN. For the web version, `cd web && npx wrangler dev` runs it locally (the build runs automatically).

When a feature should differ between the two, add a capability to both `platform.js` files rather than copying code. If HN changes its markup, refresh the pages in `tests/fixtures/` and run `npm test`.

## Disclaimer

Hacker News is a trademark of Y Combinator. This is an independent project; it is not affiliated with or endorsed by Hacker News or Y Combinator.

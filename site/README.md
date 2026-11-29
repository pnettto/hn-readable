# HN Readable — site

A personal, read-only version of HN Readable that runs as one Cloudflare Worker:
Top, Best, Past, comment threads and Stats, dark theme only. There is no HN login, so
profiles, voting, replying and commenting open on news.ycombinator.com.

- `src/worker.js`: serves `public/`, proxies the HN list and thread pages (logged out, cached at the edge),
  stats days from the HN Search API, optional AI topic labels, and redirects every
  other path (`/item`, `/user`, `/from`, …) to HN.
- `public/app/`: trimmed copies of the extension's content scripts.

```sh
npm install
npx wrangler deploy
```

Optional topic labels on Best: set `AI_PROVIDER` (`openai`, `deepseek` or `anthropic`) and,
optionally, `AI_MODEL` as vars, and the key with `npx wrangler secret put AI_API_KEY`.
Put the site behind Cloudflare Access so nobody else can spend that key.

# condense50

Paste an article URL, get minimal "over the shoulder" slide images styled like the source site (its fonts, colors and logo):

- **Headline card**: title + author
- **Quote card**: a quote you pick from the article, with attribution

Each comes in 16:9 and 1:1, as a filled slide or a card on a transparent background (PNG).

## Run

```bash
node server.js
```

Then open http://localhost:8050. No dependencies; needs Node 18+.

`node test.js` runs the self-check.

## Notes

- `server.js` serves the page and proxies article fetches (browsers can't fetch other sites directly).
- Some sites with bot protection (NYT, AP, NPR) refuse the proxy's requests.

## Hosting on GitHub Pages

GitHub Pages only serves files, so the article proxy runs as a free Cloudflare Worker (`worker.js`).

1. In the Cloudflare dashboard: **Workers & Pages → Create → Create Worker**, name it (e.g. `condense50-proxy`), deploy, then **Edit code**, replace everything with `worker.js`, and deploy again.
2. Copy the Worker's URL (like `https://condense50-proxy.<you>.workers.dev/`) into `WORKER_URL` at the top of `app.js`, then commit and push.
3. In this repo: **Settings → Pages → Deploy from a branch → main / (root)**.

If you host the page somewhere other than `jenks-omj.github.io`, add that origin to `ALLOWED_ORIGINS` in `worker.js`.

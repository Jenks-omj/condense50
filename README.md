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

- `server.js` serves the page and proxies article fetches (browsers can't fetch other sites directly). For GitHub Pages, the proxy will move to a Cloudflare Worker and `PROXY` in `app.js` will point to it.
- Some sites with bot protection (NYT, AP, NPR) refuse the proxy's requests.

# condense50

Paste an article URL, get minimal "over the shoulder" slide images styled like the source site (its fonts, colors and logo):

- **Headline card**: title + author
- **Quote card**: a quote you pick from the article, with attribution

Each comes in 16:9 and 1:1, as a filled slide or a card on a transparent background (PNG).

## Run

Double-click **condense50.app** (Mac). It starts the tool in the background and opens it in your browser. Keep the app in this folder; you can drag it to the Dock for a shortcut. The background server quits on its own about 5 minutes after you close the tab.

Needs Node.js (nodejs.org). No other dependencies. Without the app: `node server.js`, then open http://localhost:8050.

`node test.js` runs the self-check.

## Notes

- `server.js` serves the page and fetches articles for it (browsers can't read other sites directly). It only listens on this computer.
- Some sites with bot protection (NYT, AP, NPR) refuse the proxy's requests.

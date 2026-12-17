# condense50

Paste an article URL, get minimal "over the shoulder" slide images styled like the source site (its fonts, colors and logo):

- **Headline card**: title + author
- **Quote card**: a quote you pick from the article, with attribution

When the article has photos, you also get:

- **Hero image**: the photo full-bleed with the title on top, in three styles (dark fade, darkened, color band)
- **Headline + photo** and **Quote + photo**: photo on one side, text on the other
- **Headline + photo collage**: two or three of the article's photos combined

Pick the photo from the thumbnails, or click **↻ Different photo** on any set to try another.

Each comes in 16:9 and 1:1, as a filled slide or a card on a transparent background (PNG).

## Install the Chrome extension

Works on any article you can see in Chrome, including paywalled ones you're logged into, and uses the site's real fonts. Takes about a minute.

1. **[Download condense50-extension.zip](https://github.com/Jenks-omj/condense50/releases/latest/download/condense50-extension.zip)** and double-click it to unzip. You get a folder called `condense50`.
2. **Move that folder somewhere permanent**, like Documents. Chrome runs the extension from it, so deleting or moving it later removes the extension.
3. In Chrome, go to **chrome://extensions** (type it in the address bar).
4. Turn on **Developer mode** (switch in the top right).
5. Click **Load unpacked** and choose the `condense50` folder.
6. Click the puzzle-piece icon in Chrome's toolbar and **pin** condense50 so its button stays visible.

Chrome may sometimes warn about developer-mode extensions; that's expected and safe to dismiss. If Developer mode is greyed out, your work computer's IT settings block it.

**Use it:** on any article, click the condense50 button. Edit anything that came out wrong, pick a quote, and click **Download PNG** on the versions you want.
- Highlight a sentence before clicking and it becomes the quote.
- Press Esc, click Close, or click the button again to dismiss.

**Update to a new version:** download the zip again, replace your `condense50` folder with the new one, then click the reload arrow on condense50 in chrome://extensions.

## Local app (Mac)

For working from this repo. Double-click **condense50.app** (Mac). It starts the tool in the background and opens it in your browser. Keep the app in this folder; you can drag it to the Dock for a shortcut. The background server quits on its own about 5 minutes after you close the tab.

Needs Node.js (nodejs.org). No other dependencies. Without the app: `node server.js`, then open http://localhost:8050.

`node test.js` runs the self-check.

## Publishing a new extension version

Bump `version` in `manifest.json`, commit and push, then run `./release.sh`. To change the icon, edit `icons/make-icons.html` and open it in Chrome (it prints the PNGs as base64). It zips the extension files and publishes a GitHub release; the download link above always points to the newest one.

## Notes

- `core.js` is shared by both: reading the article, the picker panel, and drawing the images.
- `server.js` serves the page and fetches articles for it (browsers can't read other sites directly). It only listens on this computer.
- Some sites with bot protection (NYT, AP, NPR) refuse the proxy's requests.

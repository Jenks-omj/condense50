# condense50

Turn any article into clean "over the shoulder" slide images for a talk or a deck, styled like the site it came from: its fonts, colors and logo. Open an article, click the condense50 button, pick what you want, and download PNGs.

![A headline slide made from a NASA article: the NASA logo and name, the headline in NASA's font, and the author's byline](docs/images/headline.jpg)

## What you get

Every slide comes in **16:9** and **1:1**, either as a **filled slide** or as a **card on a transparent background** that you can place over your own slide.

**Headline**: the article's title and author.

**Quote**: a short line you pick from the article, with attribution.

![A quote card on a transparent background, shown over a dark slide: a quote from NASA Administrator Jared Isaacman in NASA's font](docs/images/quote-card.jpg)

**Hero image**: the article's photo full-bleed with the title on top, in three styles: dark fade, darkened, and a color band.

| Fade | Darkened |
|---|---|
| ![Hero slide: telescope images full-bleed with a dark fade at the bottom and the headline in white](docs/images/hero-fade.jpg) | ![Hero slide: the photo darkened with the headline centered in white](docs/images/hero-darkened.jpg) |

| Band (1:1) | Quote + photo |
|---|---|
| ![Square hero slide: the photo on top and a white band below with the headline and byline](docs/images/hero-band-square.jpg) | ![Quote slide: the photo on the left and the quote with attribution on the right](docs/images/quote-photo.jpg) |

**Headline + photo collage**: two or three of the article's photos combined next to the title and author.

![Collage slide: three telescope images tiled on the left, the headline and byline on the right](docs/images/collage.jpg)

Pick the photo from the thumbnails, or click **↻ Different photo** on any set to try another one from the article.

![The condense50 panel: editable title, author, site name and colors on the left, photo thumbnails, the quote picker, and slide previews with Download PNG buttons](docs/images/panel.jpg)

*Examples made from [a NASA article](https://www.nasa.gov/news-release/nasa-releases-first-images-from-nancy-grace-roman-space-telescope/) (NASA text and images are public domain).*

## Install the Chrome extension

Works on any article you can see in Chrome, including paywalled ones you're logged into, and uses the site's real fonts. Takes about a minute.

1. **[Download condense50-extension.zip](https://github.com/Jenks-omj/condense50/releases/latest/download/condense50-extension.zip)** and double-click it to unzip. You get a folder called `condense50`.
2. **Move that folder somewhere permanent**, like Documents. Chrome runs the extension from it, so deleting or moving it later removes the extension.
3. In Chrome, go to **chrome://extensions** (type it in the address bar).
4. Turn on **Developer mode** (switch in the top right).
5. Click **Load unpacked** and choose the `condense50` folder.
6. Click the puzzle-piece icon in Chrome's toolbar and **pin** condense50 so its button stays visible.

Chrome may sometimes warn about developer-mode extensions; that's expected and safe to dismiss. If Developer mode is greyed out, your work computer's IT settings block it.

**Use it:** on any article, click the condense50 button. Edit anything that came out wrong, pick a quote and a photo, and click **Download PNG** on the versions you want.
- Highlight a sentence before clicking and it becomes the quote.
- Press Esc, click Close, or click the button again to dismiss.

**Update to a new version:** download the zip again, replace your `condense50` folder with the new one, then click the reload arrow on condense50 in chrome://extensions.

## Local app (Mac)

For working from this repo: paste an article URL instead of using the extension. Double-click **condense50.app**; it starts the tool in the background and opens it in your browser. Keep the app in this folder (you can drag it to the Dock for a shortcut). The background server quits on its own about 5 minutes after you close the tab.

Needs Node.js 20 or newer (nodejs.org), no other dependencies. Without the app: `node server.js`, then open http://localhost:8050. `node test.js` runs the self-check.

Some sites with bot protection (NYT, AP, NPR) refuse the local app's requests; the extension works on them.

## Publishing a new extension version

Bump `version` in `manifest.json`, commit and push, then run `./release.sh`. It zips the extension files and publishes a GitHub release; the download link above always points to the newest one.

To change the icon, edit `icons/make-icons.html`, open it in Chrome, and save the PNGs it prints (as base64) into `icons/`.

## How it's built

- `core.js` is shared by the extension and the local app: reading the article, the picker panel, and drawing the images.
- `content.js` and `background.js` are the extension: it reads the page you're on, and fetches photos so cross-site images can be drawn and downloaded.
- `server.js` serves the local app and fetches articles for it (browsers can't read other sites directly). It only listens on this computer.

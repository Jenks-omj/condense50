// Cloudflare Worker: the hosted version of server.js's /proxy. Paste this into a new Worker in the Cloudflare dashboard.
// Usage: https://<worker>.workers.dev/?url=<article or asset URL>
const ALLOWED_ORIGINS = ['https://jenks-omj.github.io', 'http://localhost:8050'];

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin');
    // Fonts/CSS/images requested by the page carry the page's Origin or none; other websites' pages are refused.
    // shortcut: non-browser clients can fake or omit Origin, so this stops other sites, not scripts; add a rate limit if abused.
    if (origin && !ALLOWED_ORIGINS.includes(origin)) return new Response('Origin not allowed', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin || '*', 'Access-Control-Expose-Headers': 'X-Final-Url', 'Vary': 'Origin' };

    let target;
    try { target = new URL(new URL(request.url).searchParams.get('url')); } catch { return new Response('Bad url', { status: 400, headers: cors }); }
    if (!/^https?:$/.test(target.protocol)) return new Response('Only http(s) URLs', { status: 400, headers: cors });

    const r = await fetch(target, { headers: { 'User-Agent': 'condense50/1.0 (article slide maker)', 'Accept-Language': 'en-US,en;q=0.9' } });
    return new Response(r.body, {
      status: r.status,
      headers: { ...cors, 'Content-Type': r.headers.get('content-type') || 'application/octet-stream', 'X-Final-Url': r.url },
    });
  },
};

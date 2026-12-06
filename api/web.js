// Max's web access: open a public page as plain text, or search the web.
// POST { action: "open", url } -> { title, url, text }
// POST { action: "search", q } -> { results: [{ title, url, snippet }] }
export const config = { runtime: "edge" };

const MAX_BYTES = 1500000;
const TEXT_LIMIT = 20000;
const UA = "Mozilla/5.0 (compatible; MaxTutor/1.0; +https://learning-ai-lilac.vercel.app)";

// Only public web names: no IP addresses, no localhost or home-network names.
const publicHost = (h) => h.includes(".") && !/^[\d.]+$/.test(h) && !h.includes(":") && !/(^|\.)(localhost|local|internal|lan|home|arpa|test|invalid)$/i.test(h);

async function get(url, hops = 0) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || !publicHost(u.hostname)) throw new Error("Max can only open public web addresses.");
  const r = await fetch(u, { redirect: "manual", headers: { "User-Agent": UA, Accept: "text/html,text/plain,application/json;q=0.9,*/*;q=0.5" }, signal: AbortSignal.timeout(10000) });
  const to = r.headers.get("location");
  // Redirects are followed by hand so each new address gets the same check.
  if (r.status >= 300 && r.status < 400 && to && hops < 4) return get(new URL(to, u).href, hops + 1);
  return { r, url: u.href };
}

async function readBody(r) {
  const reader = r.body?.getReader();
  if (!reader) return "";
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    parts.push(value);
    if (size > MAX_BYTES) { reader.cancel().catch(() => {}); break; }
  }
  const all = new Uint8Array(Math.min(size, MAX_BYTES));
  let at = 0;
  for (const p of parts) { const n = Math.min(p.length, all.length - at); all.set(p.subarray(0, n), at); at += n; if (at >= all.length) break; }
  return new TextDecoder().decode(all);
}

const decode = (s) => s
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n) || 32))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16) || 32))
  .replace(/&amp;/g, "&");

export function htmlToText(html) {
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || "").trim()).replace(/\s+/g, " ");
  const body = (/<main[\s\S]*?<\/main>/i.exec(html)?.[0] || /<article[\s\S]*?<\/article>/i.exec(html)?.[0] || html)
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header|\/footer|\/blockquote|\/pre)\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<h([1-6])\b[^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ");
  const text = decode(body).replace(/[ \t\f\v\r]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { title, text };
}

async function open(url) {
  const { r, url: final } = await get(url);
  if (!r.ok) throw new Error(`That page answered with error ${r.status}.`);
  const type = r.headers.get("content-type") || "";
  if (!/text|json|xml|html/i.test(type)) throw new Error("That address isn't a web page Max can read (it may be a file or picture).");
  const raw = await readBody(r);
  const { title, text } = /html|xml/i.test(type) ? htmlToText(raw) : { title: "", text: raw.trim() };
  return { title, url: final, text: text.slice(0, TEXT_LIMIT), cut: text.length > TEXT_LIMIT };
}

// DuckDuckGo's plain HTML results, with Wikipedia as a backup when that is blocked or empty.
export function parseDuck(html) {
  const out = [], strip = (s) => decode(String(s || "").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  const links = [...html.matchAll(/<a[^>]+class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
  links.forEach((m, i) => {
    if (out.length >= 6) return;
    let href = decode(m[1]);
    const real = /[?&]uddg=([^&]+)/.exec(href);
    if (real) href = decodeURIComponent(real[1]);
    if (href.startsWith("//")) href = "https:" + href;
    if (!/^https?:\/\//.test(href) || /duckduckgo\.com\/y\.js|\/aclick/.test(href)) return;
    // The snippet sits between this result's link and the next one.
    const between = html.slice(m.index + m[0].length, links[i + 1]?.index ?? html.length);
    const snip = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/i.exec(between)?.[1];
    out.push({ title: strip(m[2]), url: href, snippet: strip(snip).slice(0, 300) });
  });
  return out;
}

async function search(q) {
  try {
    const r = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    if (r.ok) { const results = parseDuck(await r.text()); if (results.length) return results; }
  } catch {}
  const r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=5&srsearch=${encodeURIComponent(q)}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("The search didn't answer. Try again in a moment.");
  const j = await r.json();
  return (j.query?.search || []).map((x) => ({ title: x.title, url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(x.title.replace(/ /g, "_")), snippet: decode(String(x.snippet || "").replace(/<[^>]+>/g, "")).slice(0, 300) }));
}

export default async function handler(req) {
  const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "open" && typeof body.url === "string" && body.url.length < 2000) return json(200, await open(body.url.trim()));
    if (body.action === "search" && typeof body.q === "string" && body.q.trim()) return json(200, { results: await search(body.q.trim().slice(0, 200)) });
    return json(400, { error: "Ask to open a web address or search for something." });
  } catch (e) {
    return json(502, { error: e.name === "TimeoutError" ? "That took too long to answer." : e.message || "Couldn't reach that page." });
  }
}

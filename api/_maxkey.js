// Max API keys: "max_<payload>.<signature>". The payload says whose key it is; the signature (HMAC-SHA256
// with MAX_KEY_SECRET) proves Max made it. Nothing is stored, so changing MAX_KEY_SECRET cancels every key.
// shortcut: one key can't be cancelled on its own; add a list of cancelled keys (or a database) when that's needed.
const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const hmac = (secret) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export async function makeKey(secret, userId) {
  const payload = b64u(enc.encode(JSON.stringify({ u: String(userId), t: Date.now(), r: b64u(crypto.getRandomValues(new Uint8Array(6))) })));
  return `max_${payload}.${b64u(await crypto.subtle.sign("HMAC", await hmac(secret), enc.encode(payload)))}`;
}

// The key's owner ({ u, t }), or null when the key isn't one Max made.
export async function checkKey(secret, key) {
  const m = /^max_([\w-]+)\.([\w-]+)$/.exec(String(key || ""));
  if (!m || !secret) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await hmac(secret), unb64u(m[2]), enc.encode(m[1])))) return null;
    return JSON.parse(new TextDecoder().decode(unb64u(m[1])));
  } catch { return null; }
}

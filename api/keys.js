// Makes a Max API key for someone signed in with Deluxe Main.
// POST with "Authorization: Bearer <their Deluxe Main sign-in>" -> { key }
import { makeKey } from "./_maxkey.js";
export const config = { runtime: "edge" };
const MAIN = "https://deluxe-main.vercel.app";

export default async function handler(req) {
  const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const secret = process.env.MAX_KEY_SECRET;
  if (!secret) return json(503, { error: "Max's API isn't switched on yet. The site owner adds MAX_KEY_SECRET in Vercel (see the README)." });
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json(401, { error: "Sign in with Deluxe Main first." });
  const me = await fetch(MAIN + "/api/auth/me", { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!me) return json(502, { error: "Couldn't reach Deluxe Main to check who you are. Try again." });
  const user = me.ok ? (await me.json().catch(() => ({}))).user : null;
  if (!user?.id) return json(401, { error: "Your Deluxe Main sign-in has ended. Sign in again." });
  return json(200, { key: await makeKey(secret, user.id) });
}

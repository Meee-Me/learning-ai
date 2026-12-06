// Max's API in the OpenAI chat format: POST /api/v1/chat/completions with "Authorization: Bearer max_…".
// It runs the same brain as the app (api/chat.js) and returns the answer as JSON, or as a stream with "stream": true.
import chat from "../../chat.js";
import { checkKey } from "../../_maxkey.js";
import { MODELS } from "../models.js";
export const config = { runtime: "edge" };

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "POST, OPTIONS" };

export default async function handler(req) {
  const fail = (status, message, type = "invalid_request_error") => new Response(JSON.stringify({ error: { message, type } }), { status, headers: { "Content-Type": "application/json", ...CORS } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return fail(405, "Use POST.");
  const secret = process.env.MAX_KEY_SECRET;
  if (!secret) return fail(503, "Max's API isn't switched on yet.", "server_error");
  if (!(await checkKey(secret, (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim()))) return fail(401, "That Max API key isn't valid.", "authentication_error");
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.messages)) return fail(400, "Send \"messages\" in the OpenAI chat format.");

  const model = MODELS[body.model] ? body.model : "max-sonnet";
  const [mode, tier] = MODELS[model];
  // Max takes student and assistant turns; an app's system message is passed along at the start of the first one.
  const system = body.messages.filter((m) => m?.role === "system" && typeof m.content === "string").map((m) => m.content).join("\n").trim();
  const messages = body.messages.filter((m) => m?.role === "user" || m?.role === "assistant").map((m) => ({ role: m.role, content: typeof m.content === "string" || Array.isArray(m.content) ? m.content : "" }));
  const first = messages.findIndex((m) => m.role === "user" && typeof m.content === "string");
  if (system && first >= 0) messages[first] = { role: "user", content: `Instructions from the app you are being used through:\n${system}\n\n${messages[first].content}` };

  const res = await chat(new Request("https://max.internal/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages, mode, tier }), signal: req.signal }));
  if (!res.ok || !res.body) return fail(res.status >= 400 ? res.status : 502, (await res.json().catch(() => ({}))).error || "Max didn't answer.", "server_error");

  // Max's own stream carries notes between \u0001 marks (which model answered, errors). They are taken out here.
  const reader = res.body.getReader(), dec = new TextDecoder();
  let inNote = false, note = "", errorNote = "", answer = "";
  const take = (text) => {
    let out = "";
    for (const ch of text) {
      if (ch === "\u0001") { if (inNote) { try { const n = JSON.parse(note); if (n.error) errorNote = n.error; } catch {} note = ""; } inNote = !inNote; }
      else if (inNote) note += ch; else out += ch;
    }
    return out;
  };
  const id = "chatcmpl-" + crypto.randomUUID().replace(/-/g, "").slice(0, 24), created = Math.floor(Date.now() / 1000);

  if (!body.stream) {
    for (;;) { const { done, value } = await reader.read(); if (done) break; answer += take(dec.decode(value, { stream: true })); }
    if (!answer.trim()) return fail(502, errorNote || "Max didn't answer.", "server_error");
    return new Response(JSON.stringify({ id, object: "chat.completion", created, model, choices: [{ index: 0, message: { role: "assistant", content: answer }, finish_reason: "stop" }] }), { headers: { "Content-Type": "application/json", ...CORS } });
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(out) {
      const send = (o) => out.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      const chunk = (delta, finish_reason = null) => send({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason }] });
      chunk({ role: "assistant" });
      try { for (;;) { const { done, value } = await reader.read(); if (done) break; const t = take(dec.decode(value, { stream: true })); if (t) { answer += t; chunk({ content: t }); } } } catch {}
      if (!answer.trim()) send({ error: { message: errorNote || "Max didn't answer.", type: "server_error" } });
      chunk({}, "stop");
      out.enqueue(enc.encode("data: [DONE]\n\n"));
      out.close();
    },
    cancel() { reader.cancel().catch(() => {}); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", ...CORS } });
}

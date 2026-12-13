// Max's API in the OpenAI chat format: POST /api/v1/chat/completions with "Authorization: Bearer max_…".
// It runs the same brain as the app (api/chat.js) and returns the answer as JSON, or as a stream with "stream": true.
// Slow answers keep the connection alive (spaces before the JSON, or SSE comments) so long Claude replies don't time out.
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
  const enc = new TextEncoder();

  if (!body.stream) {
    const reading = (async () => { try { for (;;) { const { done, value } = await reader.read(); if (done) break; answer += take(dec.decode(value, { stream: true })); } } catch {} })();
    const result = () => answer.trim()
      ? { id, object: "chat.completion", created, model, choices: [{ index: 0, message: { role: "assistant", content: answer }, finish_reason: "stop" }] }
      : { error: { message: errorNote || "Max didn't answer.", type: "server_error" } };
    if (await Promise.race([reading.then(() => true), new Promise((r) => setTimeout(r, 15000, false))])) {
      return answer.trim() ? new Response(JSON.stringify(result()), { headers: { "Content-Type": "application/json", ...CORS } }) : fail(502, errorNote || "Max didn't answer.", "server_error");
    }
    // A slow answer (long Claude replies): Vercel drops a request that sends nothing for 25 seconds, so start the
    // reply now and send a space every few seconds (JSON ignores leading spaces) until the answer is ready.
    let beat;
    const slow = new ReadableStream({
      async start(out) {
        out.enqueue(enc.encode(" "));
        beat = setInterval(() => out.enqueue(enc.encode(" ")), 5000);
        await reading;
        clearInterval(beat);
        out.enqueue(enc.encode(JSON.stringify(result())));
        out.close();
      },
      cancel() { clearInterval(beat); reader.cancel().catch(() => {}); },
    });
    return new Response(slow, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
  }
  const stream = new ReadableStream({
    async start(out) {
      const send = (o) => out.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      const chunk = (delta, finish_reason = null) => send({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason }] });
      chunk({ role: "assistant" });
      try { for (;;) { const { done, value } = await reader.read(); if (done) break; const t = take(dec.decode(value, { stream: true })); if (t) { answer += t; chunk({ content: t }); } else out.enqueue(enc.encode(": still thinking\n\n")); } } catch {}
      if (!answer.trim()) send({ error: { message: errorNote || "Max didn't answer.", type: "server_error" } });
      chunk({}, "stop");
      out.enqueue(enc.encode("data: [DONE]\n\n"));
      out.close();
    },
    cancel() { reader.cancel().catch(() => {}); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", ...CORS } });
}

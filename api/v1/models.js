// The models Max's API offers, in the OpenAI format.
export const config = { runtime: "edge" };
export const MODELS = { "max-haiku": ["chat", "light"], "max-sonnet": ["chat", "standard"], "max-opus": ["chat", "high"], "max-ultra": ["chat", "heavy"], "max-code": ["code", "heavy"], "max-codex": ["code", "best"] };
export default function handler() {
  const data = Object.keys(MODELS).map((id) => ({ id, object: "model", created: 0, owned_by: "max" }));
  return new Response(JSON.stringify({ object: "list", data }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
}

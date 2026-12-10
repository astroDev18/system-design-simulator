// Browser-safe pieces shared by the server and the web app's types.

/** Prompt in, text out. */
export type Generate = (prompt: string, model?: "sonnet" | "haiku") => Promise<string>;

/** Pull the first JSON object out of a reply that may wrap it in prose or a code fence. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1]! : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in Claude's reply");
  return JSON.parse(body.slice(start, end + 1));
}

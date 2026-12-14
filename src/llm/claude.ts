import { existsSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";

// Claude, called from the local server so the key never reaches the browser.
// Credentials, first match wins:
//   CLAUDE_PROXY_KEY (+ optional CLAUDE_PROXY_URL): send prompts through your own Claude API wrapper,
//     POST {prompt, model} with X-API-Key, reply {response}.
//   ANTHROPIC_API_KEY, or an `ant auth login` profile: call the API directly with the official SDK.
// Both can live in this folder's .env, or in another env file named by SDS_ENV_FILE.

import type { Generate } from "./json.js";
export { extractJson, type Generate } from "./json.js";

const MODELS = { sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" } as const;

/** Load this project's .env if there is one. */
export function loadEnv(): void {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const extra = process.env.SDS_ENV_FILE;
  if (extra && existsSync(extra)) process.loadEnvFile(extra);
}

export function claudeAvailable(): boolean {
  return !!(process.env.CLAUDE_PROXY_KEY || process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE || existsSync(`${process.env.HOME}/.config/anthropic`));
}

/** After a rate limit or server error, pause instead of retrying on every request. */
let pausedUntil = 0;

export function claudeClient(client?: Anthropic): Generate {
  if (!client && process.env.CLAUDE_PROXY_KEY) return proxyClaude();
  let c = client;
  return async (prompt, model = "sonnet") => {
    if (Date.now() < pausedUntil) throw new Error(`Claude paused after an API error until ${new Date(pausedUntil).toLocaleTimeString()}.`);
    c ??= new Anthropic();
    try {
      const response = await c.beta.messages.create({
        model: MODELS[model],
        max_tokens: 16000,
        // If a safety classifier declines, the API retries on a suitable fallback model in the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: model === "sonnet" ? "default" : undefined,
        messages: [{ role: "user", content: prompt }],
      });
      if (response.stop_reason === "refusal") throw new Error("Claude declined this request.");
      const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      if (!text) throw new Error("Claude returned no text.");
      return text;
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error("Claude isn't set up: add ANTHROPIC_API_KEY to .env, or run `ant auth login`.");
      if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError) pausedUntil = Date.now() + 60_000;
      throw e;
    }
  };
}

/** Claude through your own wrapper: POST {prompt, model} with X-API-Key, reply {response}. */
export function proxyClaude(url = process.env.CLAUDE_PROXY_URL ?? "http://localhost:3001/generate", fetchImpl: typeof fetch = fetch): Generate {
  return async (prompt, model = "sonnet") => {
    const key = process.env.CLAUDE_PROXY_KEY;
    if (!key) throw new Error("Claude isn't set up: CLAUDE_PROXY_KEY is missing.");
    if (Date.now() < pausedUntil) throw new Error(`Claude paused after a wrapper error until ${new Date(pausedUntil).toLocaleTimeString()}.`);
    let res: Response;
    try {
      res = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json", "X-API-Key": key }, body: JSON.stringify({ prompt, model }) });
    } catch (e) {
      pausedUntil = Date.now() + 60_000;
      throw new Error(`Claude wrapper unreachable at ${url} (${(e as Error).message}). Is it running?`);
    }
    if (res.status >= 500 || res.status === 429) pausedUntil = Date.now() + 60_000;
    if (!res.ok) throw new Error(`Claude wrapper ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = (await res.json()) as { response?: unknown };
    if (typeof body.response !== "string" || !body.response) throw new Error("Claude wrapper returned no text.");
    return body.response;
  };
}

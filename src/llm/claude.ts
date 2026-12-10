import { existsSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";

// Claude, called from the local server so the key never reaches the browser.
// Credentials: ANTHROPIC_API_KEY in the environment or this folder's .env, or an `ant auth login` profile.

import type { Generate } from "./json.js";
export { extractJson, type Generate } from "./json.js";

const MODELS = { sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" } as const;

/** Load this project's .env if there is one. */
export function loadEnv(): void {
  if (existsSync(".env")) process.loadEnvFile(".env");
}

export function claudeAvailable(): boolean {
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE || existsSync(`${process.env.HOME}/.config/anthropic`));
}

/** After a rate limit or server error, pause instead of retrying on every request. */
let pausedUntil = 0;

export function claudeClient(client?: Anthropic): Generate {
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

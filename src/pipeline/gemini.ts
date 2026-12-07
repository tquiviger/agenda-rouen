import { ApiError, GoogleGenAI } from "@google/genai";
import type { Classifier } from "./classify";

const MAX_RETRIES = 3;
const BACKOFF_BASE_MS = 5000;
const TIMEOUT_MS = 60_000;

/**
 * Newest models are often overloaded (503s, hanging sockets); lite is enough for classification.
 * When Google retires it, the build fails and the previous deployment stays up: set GEMINI_MODEL.
 */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

/** Only overload and transport failures are worth retrying; bad output would fail the same way. */
function isTransient(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 429 || err.status >= 500;
  const name = (err as { name?: string }).name;
  return err instanceof TypeError || name === "AbortError" || name === "TimeoutError";
}

/** Items are sent as {"0": item, ...} and answers read back by index, so rewritten keys cannot cause misses. */
export function geminiClassifier(apiKey: string, model: string = DEFAULT_MODEL): Classifier {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: TIMEOUT_MS } });

  return async (system, items) => {
    const input = Object.fromEntries(items.map((item, i) => [String(i), item]));
    for (let attempt = 0; ; attempt++) {
      let text: string | undefined;
      try {
        const response = await ai.models.generateContent({
          model,
          contents: JSON.stringify(input),
          config: {
            systemInstruction: system,
            temperature: 0,
            responseMimeType: "application/json",
            maxOutputTokens: 16384,
          },
        });
        text = response.text;
      } catch (err) {
        if (isTransient(err) && attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, BACKOFF_BASE_MS * 2 ** attempt));
          continue;
        }
        throw new Error(`Gemini (${model}): ${err instanceof Error ? err.message : String(err)}`, { cause: err });
      }
      return parseAnswers(text, items.length, model);
    }
  };
}

function parseAnswers(text: string | undefined, count: number, model: string): (string | undefined)[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text ?? "");
  } catch {
    throw new Error(`Gemini (${model}): invalid JSON: ${String(text).slice(0, 200)}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Gemini (${model}): expected a JSON object, got ${String(text).slice(0, 200)}`);
  }
  const answers = parsed as Record<string, unknown>;
  return Array.from({ length: count }, (_, i) => {
    const value = answers[String(i)];
    return typeof value === "string" ? value : undefined;
  });
}

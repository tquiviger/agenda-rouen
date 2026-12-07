import { GoogleGenAI } from "@google/genai";
import type { Classifier } from "./classify";

const MAX_RETRIES = 3;
const BACKOFF_BASE_MS = 5000;
const TIMEOUT_MS = 60_000;

/**
 * Newest models are often overloaded (503s, hanging sockets); lite is enough for classification.
 * When Google retires it, the build fails and the previous deployment stays up: set GEMINI_MODEL.
 */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

export function geminiClassifier(apiKey: string, model: string = DEFAULT_MODEL): Classifier {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: TIMEOUT_MS } });

  return async (system, items) => {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: JSON.stringify(items),
          config: {
            systemInstruction: system,
            temperature: 0,
            responseMimeType: "application/json",
            maxOutputTokens: 16384,
          },
        });
        const parsed: unknown = JSON.parse(response.text ?? "");
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          throw new Error(`non-object JSON: ${String(response.text).slice(0, 200)}`);
        }
        return parsed as Record<string, string>;
      } catch (err) {
        const status = (err as { status?: number }).status ?? 0;
        const retryable = status === 429 || status >= 500 || status === 0;
        if (retryable && attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, BACKOFF_BASE_MS * 2 ** attempt));
          continue;
        }
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(`Gemini (${model}): ${message}`, { cause: err });
      }
    }
  };
}

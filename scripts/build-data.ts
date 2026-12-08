/**
 * Runs the scraping pipeline and writes data/events.json, read by the page at build time,
 * and its public copy public/events.json.
 * Exits non-zero on any pipeline problem so the Vercel build fails and the previous deployment stays live.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { allowSourceDrop, productionBaseline, productionEventsUrl } from "../src/pipeline/baseline";
import { geminiClassifier } from "../src/pipeline/gemini";
import { geoplateformeGeocoder } from "../src/pipeline/geocode";
import { localImageCopier } from "../src/pipeline/images";
import { runPipeline } from "../src/pipeline/run";
import { jdsSource } from "../src/pipeline/sources/jds";
import { openAgendaSources } from "../src/pipeline/sources/openagenda";
import type { LabeledSource } from "../src/pipeline/types";
import { DATA_FILE, PUBLIC_DATA_FILE } from "../src/lib/data";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // optional
  }
}

async function main(): Promise<void> {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey && process.env.VERCEL) {
    throw new Error("GEMINI_API_KEY is required on Vercel");
  }
  if (!geminiKey) {
    console.warn("GEMINI_API_KEY not set: events without a known category are classified as 'autre', only published hooks are kept");
  }

  // Typed so that a source cannot ship without its public label.
  const sources: LabeledSource[] = [...openAgendaSources(), jdsSource];
  const model = process.env.GEMINI_MODEL || undefined;
  const classifier = geminiKey ? geminiClassifier(geminiKey, model) : null;
  const hookWriter = geminiKey ? geminiClassifier(geminiKey, model, { retry: false }) : null;

  // Vercel restores .next/cache before each build, and `next build` leaves it in place.
  const copyImages = localImageCopier({ publicDir: "public", cacheDir: ".next/cache/event-images" });
  const geocode = geoplateformeGeocoder({ cacheFile: ".next/cache/geocoding.json" });

  const started = Date.now();
  const { file, skipped } = await runPipeline(sources, classifier, copyImages, new Date(), {
    baseline: productionBaseline(productionEventsUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL)),
    allowSourceDrop: allowSourceDrop(process.env.ALLOW_SOURCE_DROP),
    geocode,
    hookWriter,
  });

  const json = JSON.stringify(file);
  // Open data at /events.json. A public/ file rather than a route handler: Vercel keeps the
  // next.config Cache-Control on static files, not on prerendered routes. Written first so a
  // failure leaves the page's source untouched.
  await writeFile(PUBLIC_DATA_FILE, json);
  await mkdir("data", { recursive: true });
  await writeFile(DATA_FILE, json);

  console.log(`Wrote ${file.events.length} events to ${DATA_FILE} and ${PUBLIC_DATA_FILE} in ${Date.now() - started} ms`);
  console.log("Raw events per source:", file.sources);
  if (skipped.length) console.warn("Skipped (not configured):", skipped.join(", "));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

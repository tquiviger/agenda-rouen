const FALLBACK_PRODUCTION_HOST = "agenda-rouen.vercel.app";

/** `domain` is VERCEL_PROJECT_PRODUCTION_URL (no scheme), set by Vercel on every build, previews included. */
export const productionHost = (domain: string | undefined): string => domain || FALLBACK_PRODUCTION_HOST;

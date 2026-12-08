const FALLBACK_PRODUCTION_ORIGIN = "https://agenda-rouen.vercel.app";

/**
 * `domain` is VERCEL_PROJECT_PRODUCTION_URL (no scheme), set by Vercel on every build, previews included,
 * so a preview also points to production.
 */
export function productionOrigin(domain: string | undefined): string {
  return domain ? `https://${domain}` : FALLBACK_PRODUCTION_ORIGIN;
}

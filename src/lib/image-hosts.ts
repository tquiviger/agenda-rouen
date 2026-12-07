/** Hosts the Next.js image optimizer may fetch from (next.config.ts). Others are shown unoptimized. */
export const OPTIMIZABLE_IMAGE_HOSTS = [
  "img.openagenda.com",
  "cdn.openagenda.com",
  "www.jds.fr",
  "images2.productserve.com",
];

export function isOptimizable(src: string): boolean {
  try {
    const url = new URL(src);
    return url.protocol === "https:" && OPTIMIZABLE_IMAGE_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}

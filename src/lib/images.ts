/**
 * Event images are copied at build time (src/pipeline/images.ts) and served from public/img.
 * Pipeline and UI both build file names here, so what is written is what is served.
 */

/**
 * JDS detail images are 1200 px wide, other sources smaller; the copier never enlarges. 640 serves the 240-336 px
 * carousel cards on HiDPI phones, which would otherwise take 1200.
 */
export const IMAGE_WIDTHS = [320, 640, 1200] as const;
export const IMAGE_FORMATS = ["avif", "webp"] as const;

/** Directory under public/ that holds only copied images. */
export const IMAGE_DIR = "img";

export type ImageWidth = (typeof IMAGE_WIDTHS)[number];
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

export function imagePath(id: string, width: ImageWidth, format: ImageFormat): string {
  return `/${IMAGE_DIR}/${id}-${width}.${format}`;
}

export function imageSrcSet(id: string, format: ImageFormat): string {
  return IMAGE_WIDTHS.map((w) => `${imagePath(id, w, format)} ${w}w`).join(", ");
}

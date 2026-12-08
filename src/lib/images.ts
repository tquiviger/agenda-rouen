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

/** Under this width / height ratio (posters, squares), cropping to the hero or fiche frame cuts their text off. */
const WHOLE_UNDER_RATIO = 1.3;

/**
 * Shown whole on a blurred copy of itself in the hero and the fiche, rather than cropped. Carousel and list thumbnails
 * always crop. An unknown ratio (production data from before ratios, a failed read) crops.
 */
export const showsWhole = ({ image_ratio }: { image_ratio?: number }): boolean =>
  image_ratio !== undefined && image_ratio < WHOLE_UNDER_RATIO;

import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import sharp from "sharp";
import { IMAGE_DIR, IMAGE_FORMATS, IMAGE_WIDTHS, imagePath, type ImageFormat, type ImageWidth } from "../lib/images";
import { discard, USER_AGENT } from "./http";

export interface CopiedImage {
  /** Local image id (src/lib/images.ts). */
  id: string;
  /** Width / height of the published image, to 2 decimals; absent when it could not be read. */
  ratio?: number;
}

export interface ImageCopyResult {
  /** Source URL → its copy, for each image copied. */
  images: Map<string, CopiedImage>;
  /** "url: reason" for each image that could not be copied. */
  failures: string[];
}

/** Copies source images to the site so no image is loaded from a third-party host. */
export type ImageCopier = (urls: string[]) => Promise<ImageCopyResult>;

export interface ImageCopierOptions {
  /** Served at the site root. */
  publicDir: string;
  /** Encoded images, one directory per id, kept between builds. */
  cacheDir: string;
  fetch?: (url: string) => Promise<Response>;
}

const VARIANTS: [ImageWidth, ImageFormat][] = IMAGE_WIDTHS.flatMap((w) => IMAGE_FORMATS.map((f) => [w, f] as [ImageWidth, ImageFormat]));

/** What the Next.js optimizer used at its default quality 75, so images look as they did before. */
const ENCODERS = { avif: { quality: 47, effort: 3 }, webp: { quality: 75 } } satisfies Record<ImageFormat, object>;

/** Downloads dominate the time; 8 keeps each source host at a polite number of parallel requests. */
const CONCURRENCY = 8;

/**
 * One attempt, unlike sources: a failed image costs a placeholder until the next build,
 * while retries on a host that hangs would stall the build.
 */
const IMAGE_TIMEOUT_MS = 20_000;
const fetchOnce = (url: string) =>
  fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });

type Copied = CopiedImage & { url: string; downloaded: boolean; bytes: number };
type Failed = { url: string; error: string };

export function localImageCopier({ publicDir, cacheDir, fetch = fetchOnce }: ImageCopierOptions): ImageCopier {
  return async (urls) => {
    const started = Date.now();
    await rm(join(publicDir, IMAGE_DIR), { recursive: true, force: true });
    await mkdir(cacheDir, { recursive: true });

    const unique = [...new Set(urls)];
    const outcomes: (Copied | Failed)[] = [];
    let next = 0;
    const worker = async () => {
      while (next < unique.length) {
        const i = next++;
        outcomes[i] = await copy(unique[i]);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    const copied = outcomes.filter((o): o is Copied => "id" in o);
    const images = new Map(copied.map(({ url, id, ratio }) => [url, { id, ...(ratio && { ratio }) }]));
    const failures = outcomes.filter((o): o is Failed => "error" in o).map((o) => `${o.url}: ${o.error}`);
    await prune(new Set(copied.map((o) => o.id)));

    const downloaded = copied.filter((o) => o.downloaded).length;
    const megabytes = copied.reduce((sum, o) => sum + o.bytes, 0) / 1e6;
    console.log(
      `Images: ${images.size} copied (${downloaded} downloaded, ${images.size - downloaded} from cache), ` +
        `${failures.length} failed, ${megabytes.toFixed(1)} MB in ${Date.now() - started} ms`,
    );
    return { images, failures };
  };

  async function copy(url: string): Promise<Copied | Failed> {
    const id = imageId(url);
    try {
      const cached = await exists(join(cacheDir, id));
      if (!cached) await encode(await download(url), id);
      const ratio = await ratioOf(id);
      return { url, id, ...(ratio && { ratio }), downloaded: !cached, bytes: await publish(id) };
    } catch (err) {
      return { url, error: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Keeps the cache to the images of this build, so it does not grow day after day. */
  async function prune(used: Set<string>): Promise<void> {
    for (const entry of await readdir(cacheDir)) {
      if (!used.has(entry)) await rm(join(cacheDir, entry), { recursive: true, force: true });
    }
  }

  async function download(url: string): Promise<Buffer> {
    const res = await fetch(url);
    if (!res.ok) {
      await discard(res);
      throw new Error(`HTTP ${res.status}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  /** Writes to a temporary directory renamed at the end, so an interrupted build leaves no partial entry. */
  async function encode(source: Buffer, id: string): Promise<void> {
    const tmp = join(cacheDir, `${id}.${randomUUID()}.tmp`);
    await mkdir(tmp, { recursive: true });
    try {
      // Decoded and rotated once, not once per variant.
      const { data, info } = await sharp(source).rotate().raw().toBuffer({ resolveWithObject: true });
      const raw = { width: info.width, height: info.height, channels: info.channels };
      for (const [width, format] of VARIANTS) {
        const out = await sharp(data, { raw })
          .resize({ width, withoutEnlargement: true })
          .toFormat(format, ENCODERS[format])
          .toBuffer();
        await writeFile(join(tmp, basename(imagePath(id, width, format))), out);
      }
      await rename(tmp, join(cacheDir, id));
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }

  /**
   * Read from the encoded file, so cache hits get it too. A failed read only costs the ratio: the UI then crops the
   * image, as it did before ratios existed.
   */
  async function ratioOf(id: string): Promise<number | undefined> {
    try {
      const { width, height } = await sharp(join(cacheDir, id, basename(imagePath(id, 1200, "webp")))).metadata();
      return width && height ? Math.round((width / height) * 100) / 100 : undefined;
    } catch (err) {
      console.warn(`Images: no ratio for ${id}:`, err instanceof Error ? err.message : err);
      return undefined;
    }
  }

  /** Returns the bytes published. */
  async function publish(id: string): Promise<number> {
    let bytes = 0;
    for (const [width, format] of VARIANTS) {
      const target = join(publicDir, imagePath(id, width, format));
      await mkdir(dirname(target), { recursive: true });
      await copyFile(join(cacheDir, id, basename(target)), target);
      bytes += (await stat(target)).size;
    }
    return bytes;
  }
}

/** Variants and encoders are hashed in: changing them must re-encode, not reuse stale cache entries. */
function imageId(url: string): string {
  return createHash("sha256").update(JSON.stringify([url, VARIANTS, ENCODERS])).digest("hex").slice(0, 16);
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

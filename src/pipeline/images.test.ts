import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { imagePath } from "../lib/images";
import { localImageCopier } from "./images";

const PHOTO = "https://img.example.com/photo.jpg";

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: "#c0ffee" } }).png().toBuffer();
}

/** Fake network: each URL answers with the given body, or a 404 when unknown. */
function fakeFetch(bodies: Record<string, Buffer | string>) {
  return async (url: string) => {
    const body = bodies[url];
    if (body === undefined) return new Response("", { status: 404 });
    return new Response(typeof body === "string" ? body : new Uint8Array(body));
  };
}

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "images-test-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const dirs = (publicName = "public") => ({ publicDir: join(root, publicName), cacheDir: join(root, "cache") });
const published = (publicDir: string, path: string) => sharp(join(publicDir, path)).metadata();

describe("localImageCopier", () => {
  it("publishes each image as AVIF and WebP at every width, never enlarged", async () => {
    const { publicDir, cacheDir } = dirs();
    const copy = localImageCopier({ publicDir, cacheDir, fetch: fakeFetch({ [PHOTO]: await png(800, 500) }) });

    const { ids, failures } = await copy([PHOTO]);

    expect(failures).toEqual([]);
    const id = ids.get(PHOTO)!;
    expect(await published(publicDir, imagePath(id, 320, "avif"))).toMatchObject({ format: "heif", width: 320, height: 200 });
    expect(await published(publicDir, imagePath(id, 640, "avif"))).toMatchObject({ format: "heif", width: 640, height: 400 });
    expect(await published(publicDir, imagePath(id, 1200, "avif"))).toMatchObject({ format: "heif", width: 800 });
    expect(await published(publicDir, imagePath(id, 640, "webp"))).toMatchObject({ format: "webp", width: 640 });
    expect(await published(publicDir, imagePath(id, 320, "webp"))).toMatchObject({ format: "webp", width: 320 });
    expect(await published(publicDir, imagePath(id, 1200, "webp"))).toMatchObject({ format: "webp", width: 800 });
  });

  it("applies the EXIF orientation and keeps transparency", async () => {
    const { publicDir, cacheDir } = dirs();
    const portrait = await sharp({ create: { width: 800, height: 500, channels: 3, background: "#c0ffee" } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const transparent = await sharp({ create: { width: 400, height: 400, channels: 4, background: "#c0ffee80" } })
      .png()
      .toBuffer();
    const LOGO = "https://img.example.com/logo.png";
    const copy = localImageCopier({ publicDir, cacheDir, fetch: fakeFetch({ [PHOTO]: portrait, [LOGO]: transparent }) });

    const { ids } = await copy([PHOTO, LOGO]);

    expect(await published(publicDir, imagePath(ids.get(PHOTO)!, 320, "webp"))).toMatchObject({ width: 320, height: 512 });
    expect(await published(publicDir, imagePath(ids.get(LOGO)!, 320, "webp"))).toMatchObject({ hasAlpha: true });
  });

  it("reports images it cannot fetch or decode, and still copies the others", async () => {
    const gone = "https://img.example.com/gone.jpg";
    const html = "https://img.example.com/login.jpg";
    const copy = localImageCopier({
      ...dirs(),
      fetch: fakeFetch({ [PHOTO]: await png(400, 300), [html]: "<html>Please log in</html>" }),
    });

    const { ids, failures } = await copy([gone, html, PHOTO]);

    expect([...ids.keys()]).toEqual([PHOTO]);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatch(/^https:\/\/img\.example\.com\/gone\.jpg: .*404/);
    expect(failures[1]).toMatch(/^https:\/\/img\.example\.com\/login\.jpg: /);
  });

  it("reuses the images of an earlier build without downloading them again", async () => {
    const yesterday = dirs("public-yesterday");
    await localImageCopier({ ...yesterday, fetch: fakeFetch({ [PHOTO]: await png(800, 500) }) })([PHOTO]);

    const today = dirs("public-today");
    const offline = async (): Promise<Response> => Promise.reject(new Error("network down"));
    const { ids, failures } = await localImageCopier({ ...today, fetch: offline })([PHOTO]);

    expect(failures).toEqual([]);
    expect(await published(today.publicDir, imagePath(ids.get(PHOTO)!, 1200, "avif"))).toMatchObject({ width: 800 });
  });

  it("drops images that are no longer used, from the site and from the cache", async () => {
    const past = "https://img.example.com/past.jpg";
    const { publicDir, cacheDir } = dirs();
    const online = fakeFetch({ [PHOTO]: await png(400, 300), [past]: await png(400, 300) });
    const first = await localImageCopier({ publicDir, cacheDir, fetch: online })([PHOTO, past]);
    const pastFile = join(publicDir, imagePath(first.ids.get(past)!, 320, "webp"));

    await localImageCopier({ publicDir, cacheDir, fetch: online })([PHOTO]);

    await expect(stat(pastFile)).rejects.toThrow(/ENOENT/);
    const offline = async (): Promise<Response> => Promise.reject(new Error("network down"));
    const { failures } = await localImageCopier({ publicDir, cacheDir, fetch: offline })([past]);
    expect(failures).toEqual([`${past}: network down`]);
  });
});

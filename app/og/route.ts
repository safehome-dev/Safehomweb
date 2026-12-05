import sharp from "sharp";
import { OG_HEIGHT, OG_WIDTH } from "@/lib/seo";

/**
 * Serves a listing photo as a small JPEG for link previews.
 *
 * Phone photos are often several MB and WhatsApp silently drops preview images
 * past a few hundred KB, so every preview is cropped to the card size and
 * re-encoded here as a ~50-120 KB JPEG, whatever was uploaded.
 *
 * The original is fetched and resized here rather than through Supabase's
 * image transformation endpoint: that is a plan feature, and when it stopped
 * being available every preview lost its photo.
 *
 * Only images from this project's Storage are accepted, so the route can't be
 * used to proxy arbitrary URLs.
 */

export const runtime = "nodejs";

const STORAGE_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`;

export async function GET(request: Request) {
  const src = new URL(request.url).searchParams.get("src") ?? "";
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !src.startsWith(STORAGE_PREFIX)) {
    return new Response("Not found", { status: 404 });
  }

  // Originals can be several MB, past what Next's data cache stores, so skip
  // it: the CDN caches the small JPEG this returns instead.
  const upstream = await fetch(src, { cache: "no-store" });
  if (!upstream.ok) return new Response("Not found", { status: 404 });

  let jpeg: Buffer;
  try {
    jpeg = await sharp(Buffer.from(await upstream.arrayBuffer()))
      .rotate() // honour the phone's EXIF orientation before cropping
      .resize(OG_WIDTH, OG_HEIGHT, { fit: "cover" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 75, mozjpeg: true })
      .toBuffer();
  } catch {
    // Not an image sharp can read (e.g. a HEIC upload).
    return new Response("Not found", { status: 404 });
  }

  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      // Photos for a given path never change (uploads get new names), so the
      // CDN can keep this for good.
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    },
  });
}

// news-image-20261129 — "The Sunday Globe", 29 November 2026.
// The entry is a single front-page image (entry.png, JPEG bytes under
// that name). This program checks it against the competition's caps and
// writes an identical copy to the output directory. It uses no network
// and no clock, so two runs always agree byte for byte.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_BYTES = 1048576;
const MAX_SIDE = 1024;
const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(HERE, "entry.png");

function fail(message: string): never {
  console.error(`entry rejected: ${message}`);
  process.exit(1);
}

function pngDimensions(bytes: Uint8Array): [number, number] {
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!magic.every((b, i) => bytes[i] === b)) fail("not a PNG (bad signature)");
  if (bytes.length < 24) fail("PNG too short for a header");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const tail = bytes.subarray(bytes.length - 12);
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  if (tailView.getUint32(4) !== 0x49454e44) fail("PNG missing its IEND chunk");
  return [width, height];
}

function jpegDimensions(bytes: Uint8Array): [number, number] {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) fail("not a JPEG (bad start marker)");
  let at = 2;
  while (at + 9 <= bytes.length) {
    if (bytes[at] !== 0xff) fail("JPEG marker prefix broken");
    const marker = bytes[at + 1];
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (length < 2 || at + 2 + length > bytes.length) fail("JPEG segment overruns the file");
    const isFrame = marker >= 0xc0 && marker <= 0xcf;
    const excluded = marker === 0xc4 || marker === 0xc8 || marker === 0xcc;
    if (isFrame && !excluded) {
      const height = (bytes[at + 5] << 8) | bytes[at + 6];
      const width = (bytes[at + 7] << 8) | bytes[at + 8];
      return [width, height];
    }
    at += 2 + length;
  }
  return fail("no JPEG frame header found");
}

const image = readFileSync(SOURCE);
if (image.length === 0) fail("entry.png is empty");
if (image.length > MAX_BYTES) {
  fail(`entry.png is ${image.length} bytes, over the ${MAX_BYTES} cap`);
}
const isPng = image[0] === 0x89 && image[1] === 0x50;
const [width, height] = isPng ? pngDimensions(image) : jpegDimensions(image);
if (width === 0 || height === 0) fail("image has a zero side");
if (width > MAX_SIDE || height > MAX_SIDE) {
  fail(`image is ${width}x${height}, over the ${MAX_SIDE} cap`);
}
if (!isPng) {
  const end = image.subarray(image.length - 2);
  if (end[0] !== 0xff || end[1] !== 0xd9) fail("JPEG missing its end marker");
}

const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || "output");
const outPath = join(outDir, "entry.png");
mkdirSync(outDir, { recursive: true });
writeFileSync(outPath, image);

const placed = readFileSync(outPath);
const digest = createHash("sha256").update(image).digest("hex");
if (!placed.equals(image)) fail("placed copy differs from entry.png");
if (createHash("sha256").update(placed).digest("hex") !== digest) {
  fail("placed copy hash differs from entry.png");
}

const format = isPng ? "PNG" : "JPEG";
console.log(
  `entry.png (${format}) -> ${outPath} [${width}x${height}, ${placed.length} bytes, sha256 ${digest}]`
);

/**
 * Tiny synthetic PNG/JPEG headers for image-validation tests. Only the bytes
 * the size reader looks at are real; the rest is padding up to `total` bytes.
 */
export function fakePng(width: number, height: number, total = 20_000): Uint8Array {
  const b = new Uint8Array(total);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // IHDR chunk length (13) + type, then big-endian width and height.
  b.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

export function fakeJpeg(width: number, height: number, total = 20_000): Uint8Array {
  const b = new Uint8Array(total);
  // SOI, an APP0 segment to skip, then SOF0 carrying the size.
  b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], 0);
  b.set([0xff, 0xc0, 0x00, 0x11, 0x08], 20);
  new DataView(b.buffer).setUint16(25, height);
  new DataView(b.buffer).setUint16(27, width);
  return b;
}

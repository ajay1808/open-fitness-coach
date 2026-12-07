// Tiny ZIP and gzip reader built on the browser's DecompressionStream, for bulk exports
// (Strava "Download your data", Garmin Connect export, COROS/Polar archives). No dependencies.

async function inflate(bytes, format) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const gunzip = (bytes) => inflate(bytes, 'gzip');

// Yields { name, bytes } for every file in the archive. filter(name) skips entries early.
export async function* unzip(buffer, filter = () => true) {
  const dv = new DataView(buffer);
  let eocd = -1;
  for (let i = dv.byteLength - 22; i >= Math.max(0, dv.byteLength - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a zip file');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Corrupt zip directory');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buffer, p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/') || !filter(name)) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const raw = new Uint8Array(buffer, start, csize);
    if (method === 0) yield { name, bytes: raw.slice() };
    else if (method === 8) yield { name, bytes: await inflate(raw, 'deflate-raw') };
    // other methods (rare in exports) are skipped
  }
}

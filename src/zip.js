// A small zip writer (files stored without compression), so a set of files can be saved as one download.
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = bytes => { let c = 0xffffffff; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const toBytes = async d => typeof d === "string" ? new TextEncoder().encode(d) : d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);

// files: [{ name, data }], data being text, a Blob, an ArrayBuffer or a typed array. Two files with one name get " (2)".
export async function makeZip(files) {
  const now = new Date(), parts = [], central = [], used = new Set();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;
  for (const f of files) {
    let name = f.name;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = f.name.replace(/(\.[^./]*)?$/, ` (${n})$1`);
    used.add(name.toLowerCase());
    const nm = new TextEncoder().encode(name), data = await toBytes(f.data), crc = crc32(data);
    // The fields a file's own header and the list at the end have in common. Flag 0x800: the name is UTF-8.
    const common = v => { v.setUint16(0, 20, true); v.setUint16(2, 0x800, true); v.setUint16(4, 0, true); v.setUint16(6, time, true); v.setUint16(8, date, true); v.setUint32(10, crc, true); v.setUint32(14, data.length, true); v.setUint32(18, data.length, true); v.setUint16(22, nm.length, true); };
    const head = new Uint8Array(30), hv = new DataView(head.buffer); hv.setUint32(0, 0x04034b50, true); common(new DataView(head.buffer, 4));
    const cen = new Uint8Array(46), cv = new DataView(cen.buffer); cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); common(new DataView(cen.buffer, 6)); cv.setUint32(42, offset, true);
    parts.push(head, nm, data); central.push(cen, nm);
    offset += 30 + nm.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32 as nodeCrc } from "node:zlib";
import { crc32, makeZip } from "../Frontend/js/zip.js";

test("crc32 matches Node's", () => {
  for (const s of ["", "a", "BOI ST#N", "x".repeat(5000)]) {
    const bytes = new TextEncoder().encode(s);
    assert.equal(crc32(bytes), nodeCrc(bytes));
  }
});

test("makeZip writes every file so it reads back with the right names, sizes and CRCs", () => {
  const files = [
    { name: "BOI-STN-bio.txt", data: new TextEncoder().encode("Every song is a letter.\n") },
    { name: "BOI-STN-photo-1.jpg", data: new Uint8Array(70000).map((_, i) => (i * 7) & 255) },
    { name: "ünïcode.txt", data: new Uint8Array([1, 2, 3]) },
  ];
  const zip = Buffer.from(makeZip(files, new Date(2026, 11, 15, 3, 30, 10)));
  const eocd = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocd), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocd + 10), 3);
  let at = zip.readUInt32LE(eocd + 16);
  for (const f of files) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    const nameLen = zip.readUInt16LE(at + 28);
    assert.equal(zip.toString("utf8", at + 46, at + 46 + nameLen), f.name);
    const local = zip.readUInt32LE(at + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const size = zip.readUInt32LE(local + 18);
    const start = local + 30 + zip.readUInt16LE(local + 26);
    const data = zip.subarray(start, start + size);
    assert.deepEqual(new Uint8Array(data), f.data);
    assert.equal(zip.readUInt32LE(local + 14), nodeCrc(data));
    at += 46 + nameLen;
  }
});

import type { JSZipObject, JSZipStreamHelper } from "jszip";

// JSZip documents the browser stream method, but omits it from JSZipObject's types.
type StreamableZipObject = JSZipObject & {
  internalStream(type: "uint8array"): JSZipStreamHelper<Uint8Array>;
};

export function validatePreviewArchive(bytes: Uint8Array) {
  // Inspect ZIP's end-of-central-directory record before allocating entry objects.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset--) {
    if (view.getUint32(offset, true) !== 0x06054b50 ||
        offset + 22 + view.getUint16(offset + 20, true) !== bytes.length) continue;

    const count = view.getUint16(offset + 10, true);
    const directorySize = view.getUint32(offset + 12, true);
    const directoryStart = view.getUint32(offset + 16, true);
    if (view.getUint32(offset + 4, true) === 0 &&
        view.getUint16(offset + 8, true) === count &&
        count <= 200 && directorySize <= 1024 * 1024 && directoryStart + directorySize === offset) {
      // Count actual central headers as well. The end record itself is untrusted.
      let entry = directoryStart;
      for (let index = 0; index < count; index++) {
        if (entry + 46 > offset || view.getUint32(entry, true) !== 0x02014b50) break;
        entry += 46 + view.getUint16(entry + 28, true) +
          view.getUint16(entry + 30, true) + view.getUint16(entry + 32, true);
      }
      if (entry === offset && (count > 0 || directorySize === 0)) return;
    }
    break;
  }
  throw new Error("This ZIP cannot be opened in the portal. Download the full archive to review it.");
}

export function readZipEntry(file: JSZipObject, byteLimit: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    const stream = (file as StreamableZipObject).internalStream("uint8array");
    stream.on("data", (chunk) => {
      size += chunk.byteLength;
      if (size > byteLimit) {
        stream.pause();
        chunks.length = 0;
        reject(new Error("This file exceeds the portal preview or file download limit."));
        return;
      }
      chunks.push(chunk);
    }).on("error", reject).on("end", () => {
      const fileBytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        fileBytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      resolve(fileBytes);
    }).resume();
  });
}

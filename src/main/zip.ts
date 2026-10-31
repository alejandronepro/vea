/**
 * Reading entries out of a zip archive, which is what a .pptx is.
 *
 * Vea ships no node_modules, so this is the little of a zip reader it needs:
 * the central directory, stored and deflated entries, no zip64. It reads the
 * file a piece at a time rather than all at once, because a deck with a video
 * in it can be hundreds of megabytes and only a few kilobytes of it are XML.
 */

import fs from 'fs';
import { pipeline } from 'stream/promises';
import zlib from 'zlib';

interface ZipEntry {
  method: number;
  compressedSize: number;
  localOffset: number;
}

export class ZipFile {
  private constructor(
    private readonly file: string,
    private readonly fd: number,
    private readonly entries: Map<string, ZipEntry>,
  ) {}

  static open(file: string): ZipFile {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const tailLength = Math.min(size, 65_557);
      const tail = readAt(fd, size - tailLength, tailLength);
      let end = -1;
      for (let i = tail.length - 22; i >= 0; i--) {
        if (tail.readUInt32LE(i) === 0x06054b50) {
          end = i;
          break;
        }
      }
      if (end < 0) throw new Error('not a zip archive');

      const count = tail.readUInt16LE(end + 10);
      const directorySize = tail.readUInt32LE(end + 12);
      const directory = readAt(fd, tail.readUInt32LE(end + 16), directorySize);

      const entries = new Map<string, ZipEntry>();
      let offset = 0;
      for (let n = 0; n < count && offset + 46 <= directory.length && directory.readUInt32LE(offset) === 0x02014b50; n++) {
        const nameLength = directory.readUInt16LE(offset + 28);
        const extraLength = directory.readUInt16LE(offset + 30);
        const commentLength = directory.readUInt16LE(offset + 32);
        entries.set(directory.toString('utf8', offset + 46, offset + 46 + nameLength), {
          method: directory.readUInt16LE(offset + 10),
          compressedSize: directory.readUInt32LE(offset + 20),
          localOffset: directory.readUInt32LE(offset + 42),
        });
        offset += 46 + nameLength + extraLength + commentLength;
      }
      return new ZipFile(file, fd, entries);
    } catch (err) {
      fs.closeSync(fd);
      throw err;
    }
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  names(): string[] {
    return [...this.entries.keys()];
  }

  /** An entry as text, or '' when it is missing or in a form we cannot read. */
  text(name: string): string {
    const entry = this.entries.get(name);
    if (!entry) return '';
    const raw = readAt(this.fd, this.dataStart(entry), entry.compressedSize);
    if (entry.method === 0) return raw.toString('utf8');
    if (entry.method === 8) return zlib.inflateRawSync(raw).toString('utf8');
    return '';
  }

  /** Copy an entry to `dest`, streaming. False when it cannot be read. */
  async extract(name: string, dest: string): Promise<boolean> {
    const entry = this.entries.get(name);
    if (!entry || (entry.method !== 0 && entry.method !== 8)) return false;
    const start = this.dataStart(entry);
    if (entry.compressedSize === 0) {
      fs.writeFileSync(dest, Buffer.alloc(0));
      return true;
    }
    const input = fs.createReadStream(this.file, { start, end: start + entry.compressedSize - 1 });
    const output = fs.createWriteStream(dest);
    if (entry.method === 0) await pipeline(input, output);
    else await pipeline(input, zlib.createInflateRaw(), output);
    return true;
  }

  close(): void {
    try {
      fs.closeSync(this.fd);
    } catch {
      // already closed
    }
  }

  private dataStart(entry: ZipEntry): number {
    const header = readAt(this.fd, entry.localOffset, 30);
    if (header.readUInt32LE(0) !== 0x04034b50) throw new Error('bad zip entry');
    return entry.localOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
  }
}

function readAt(fd: number, position: number, length: number): Buffer {
  const buffer = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const n = fs.readSync(fd, buffer, done, length - done, position + done);
    if (n === 0) break;
    done += n;
  }
  return done === length ? buffer : buffer.subarray(0, done);
}

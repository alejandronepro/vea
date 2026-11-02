/**
 * A certificate for the remote's HTTPS port.
 *
 * Browsers only let a page share the screen from a secure origin, and a page
 * served from a church laptop's IP address can only be secure with a
 * certificate of its own. Nobody can vouch for an address on a private
 * network, so it is self-signed: the presenter's browser warns once, and the
 * page tells them that is expected.
 *
 * Written by hand in DER, because Node can sign but not build a certificate,
 * and this is the only one Vea ever needs. ECDSA P-256, with the computer's
 * addresses as subject alternative names so the only complaint is "not
 * trusted", never "wrong address".
 */

import { app } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { appendErrorLog } from './store';

export interface TlsPair {
  key: string;
  cert: string;
}

// ── DER ─────────────────────────────────────────────────────────────────────

function len(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function tlv(tag: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), len(body.length), body]);
}

const seq = (...parts: Buffer[]) => tlv(0x30, ...parts);
const set = (...parts: Buffer[]) => tlv(0x31, ...parts);

function oid(dotted: string): Buffer {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [a * 40 + b];
  for (const n of rest) {
    const chunk = [n & 0x7f];
    for (let v = n >> 7; v > 0; v >>= 7) chunk.unshift((v & 0x7f) | 0x80);
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
}

function int(bytes: Buffer): Buffer {
  // Positive: a leading 1 bit would read as negative.
  return tlv(0x02, bytes[0] & 0x80 ? Buffer.concat([Buffer.from([0]), bytes]) : bytes);
}

function time(date: Date): Buffer {
  const iso = date.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';
  return date.getUTCFullYear() < 2050
    ? tlv(0x17, Buffer.from(iso.slice(2), 'ascii'))
    : tlv(0x18, Buffer.from(iso, 'ascii'));
}

function name(common: string): Buffer {
  return seq(set(seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from(common, 'utf8')))));
}

function ipBytes(ip: string): Buffer | null {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null;
  return Buffer.from(parts);
}

/** A self-signed certificate for these IPv4 addresses and "localhost". */
export function makeCertificate(ips: string[], days = 825): TlsPair {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const ecdsaSha256 = seq(oid('1.2.840.10045.4.3.2'));

  const names = [tlv(0x82, Buffer.from('localhost', 'ascii'))];
  for (const ip of ips) {
    const bytes = ipBytes(ip);
    if (bytes) names.push(tlv(0x87, bytes));
  }
  const extensions = tlv(
    0xa3,
    seq(
      // subjectAltName
      seq(oid('2.5.29.17'), tlv(0x04, seq(...names))),
      // basicConstraints: not a CA
      seq(oid('2.5.29.19'), tlv(0x04, seq())),
      // extKeyUsage: serverAuth
      seq(oid('2.5.29.37'), tlv(0x04, seq(oid('1.3.6.1.5.5.7.3.1')))),
    ),
  );

  const now = Date.now();
  const tbs = seq(
    tlv(0xa0, int(Buffer.from([2]))),
    int(crypto.randomBytes(16)),
    ecdsaSha256,
    name('Vea'),
    seq(time(new Date(now - 24 * 3600_000)), time(new Date(now + days * 24 * 3600_000))),
    name('Vea'),
    spki,
    extensions,
  );
  const signature = crypto.sign('sha256', tbs, privateKey);
  const der = seq(tbs, ecdsaSha256, tlv(0x03, Buffer.concat([Buffer.from([0]), signature])));

  const b64 = der.toString('base64').replace(/(.{64})/g, '$1\n').trim();
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    cert: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`,
  };
}

// ── On disk ─────────────────────────────────────────────────────────────────

function file(): string {
  return path.join(app.getPath('userData'), 'remote-tls.json');
}

/**
 * The saved certificate while it still covers these addresses and has a month
 * left; a new one otherwise. Keeping it means a presenter's browser that was
 * told "continue anyway" last week is not asked again.
 */
export function tlsFor(ips: string[]): TlsPair {
  try {
    const saved = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<TlsPair>;
    if (typeof saved.key === 'string' && typeof saved.cert === 'string') {
      const x509 = new crypto.X509Certificate(saved.cert);
      const fresh = new Date(x509.validTo).getTime() - Date.now() > 30 * 24 * 3600_000;
      const covers = ips.every((ip) => x509.checkIP(ip) !== undefined);
      if (fresh && covers) return { key: saved.key, cert: saved.cert };
    }
  } catch {
    // None yet, or unreadable: make one.
  }
  const pair = makeCertificate(ips);
  try {
    fs.writeFileSync(file(), JSON.stringify(pair), { mode: 0o600 });
  } catch (err) {
    appendErrorLog('could not save remote certificate', String(err));
  }
  return pair;
}

// FLAC → PCM WAV for PPTX export (DeckCraft fb0f0ab0, 333b8420, 5d83e66e, fd2f5e6b): PowerPoint can't play
// an embedded FLAC clip (it reports it as zero-length), so an exported deck carries a WAV copy instead. A small,
// pure FLAC decoder (no browser audio API: decodeAudioData would resample and round to floats), and a WAV
// writer that widens the samples losslessly (8 / 12 → 16 bits, 20 → 24 bits).

/** The extra bytes the WAV copies of one export may take together (DeckCraft MAX_CONVERTED_AUDIO). */
export const MAX_CONVERTED_AUDIO = 64 << 20;

export interface FlacAudio {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** One array per channel, in FLAC's channel order. */
  samples: Int32Array[];
}

/** Whether `bytes` / `mime` is FLAC (the "fLaC" mark, after an ID3 tag when there is one, or its MIME type). */
export function isFlac(bytes: Uint8Array, mime = ''): boolean {
  const base = mime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/flac' || base === 'audio/x-flac') return true;
  const at = id3Length(bytes);
  return bytes[at] === 0x66 && bytes[at + 1] === 0x4c && bytes[at + 2] === 0x61 && bytes[at + 3] === 0x43;
}

/** The length of a leading ID3v2 tag (0: none). */
function id3Length(b: Uint8Array): number {
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return 0;
  const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
  return 10 + size + (b[5] & 0x10 ? 10 : 0);
}

export class FlacTooLarge extends Error {
  constructor() { super('변환한 오디오가 내보내기 한도를 넘습니다'); }
}

class Bits {
  pos = 0; // in bits
  constructor(private b: Uint8Array, start: number) { this.pos = start * 8; }
  get bytePos() { return this.pos >> 3; }
  get end() { return this.pos >= this.b.length * 8; }
  bits(n: number): number {
    if (this.pos + n > this.b.length * 8) throw new Error('FLAC 데이터가 중간에 끊겼습니다');
    let v = 0;
    while (n > 0) {
      const byte = this.b[this.pos >> 3];
      const avail = 8 - (this.pos & 7);
      const take = Math.min(avail, n);
      v = v * (1 << take) + ((byte >> (avail - take)) & ((1 << take) - 1));
      this.pos += take;
      n -= take;
    }
    return v;
  }
  signed(n: number): number {
    if (n === 0) return 0;
    const u = this.bits(n);
    return u >= 2 ** (n - 1) ? u - 2 ** n : u;
  }
  /** The number of 0 bits before the next 1. */
  unary(): number {
    let n = 0;
    for (;;) {
      if (this.pos >= this.b.length * 8) throw new Error('FLAC 데이터가 중간에 끊겼습니다');
      const off = this.pos & 7;
      const rest = this.b[this.pos >> 3] & (0xff >> off);
      if (rest === 0) { n += 8 - off; this.pos += 8 - off; continue; }
      const lead = Math.clz32(rest) - 24 - off;
      n += lead;
      this.pos += lead + 1;
      return n;
    }
  }
  align() { this.pos = (this.pos + 7) & ~7; }
}

const BLOCK = [0, 192, 576, 1152, 2304, 4608, 0, 0, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768];
const SIZE = [0, 8, 12, 0, 16, 20, 24, 32];

/**
 * Decodes a FLAC stream. `maxValues` caps the decoded sample values (all channels), checked as it goes
 * (FlacTooLarge past it), so a stream with no declared length can't run away. Malformed data throws.
 */
export function decodeFlac(data: Uint8Array, maxValues = Infinity): FlacAudio {
  let at = id3Length(data);
  if (!(data[at] === 0x66 && data[at + 1] === 0x4c && data[at + 2] === 0x61 && data[at + 3] === 0x43)) throw new Error('FLAC 파일이 아닙니다');
  at += 4;
  let info: { rate: number; channels: number; bps: number; total: number } | null = null;
  for (let last = false; !last;) {
    if (at + 4 > data.length) throw new Error('FLAC 메타데이터가 끊겼습니다');
    last = (data[at] & 0x80) !== 0;
    const type = data[at] & 0x7f;
    const len = (data[at + 1] << 16) | (data[at + 2] << 8) | data[at + 3];
    at += 4;
    if (at + len > data.length) throw new Error('FLAC 메타데이터가 끊겼습니다');
    if (type === 0) {
      if (len < 34) throw new Error('FLAC STREAMINFO가 잘못되었습니다');
      const r = new Bits(data, at + 10);
      const rate = r.bits(20), channels = r.bits(3) + 1, bps = r.bits(5) + 1, total = r.bits(36);
      info = { rate, channels, bps, total };
    }
    at += len;
  }
  if (!info || !info.rate) throw new Error('FLAC STREAMINFO가 없습니다');
  if (info.total && info.total * info.channels > maxValues) throw new FlacTooLarge();
  let out: Int32Array[] = Array.from({ length: info.channels }, () => new Int32Array(info.total || 4096));
  let frames = 0;
  const r = new Bits(data, at);
  while (r.bytePos + 2 <= data.length) {
    if (info.total && frames >= info.total) break;
    // Frame header: sync 0b11111111111110, reserved, blocking strategy.
    if (data[r.bytePos] !== 0xff || (data[r.bytePos + 1] & 0xfe) !== 0xf8) {
      if (frames) break; // trailing tag or padding after the last frame
      throw new Error('FLAC 프레임을 찾지 못했습니다');
    }
    r.bits(16);
    const bsCode = r.bits(4), rateCode = r.bits(4), chan = r.bits(4), sizeCode = r.bits(3);
    r.bits(1);
    // The frame / sample number, UTF-8 coded.
    const first = r.bits(8);
    let extra = 0;
    for (let m = 0x80; first & m && m > 1; m >>= 1) extra++;
    if (extra === 1 || extra > 7) throw new Error('FLAC 프레임 번호가 잘못되었습니다');
    for (let i = 1; i < extra; i++) r.bits(8);
    let block = BLOCK[bsCode];
    if (bsCode === 6) block = r.bits(8) + 1;
    else if (bsCode === 7) block = r.bits(16) + 1;
    if (!block) throw new Error('FLAC 블록 크기가 잘못되었습니다');
    if (rateCode === 12) r.bits(8);
    else if (rateCode === 13 || rateCode === 14) r.bits(16);
    else if (rateCode === 15) throw new Error('FLAC 샘플 속도가 잘못되었습니다');
    r.bits(8); // CRC-8
    const bps = sizeCode === 0 ? info.bps : SIZE[sizeCode];
    if (!bps) throw new Error('FLAC 샘플 크기가 잘못되었습니다');
    const nch = chan < 8 ? chan + 1 : chan <= 10 ? 2 : 0;
    if (!nch || nch !== info.channels) throw new Error('FLAC 채널 배치가 잘못되었습니다');
    if ((frames + block) * nch > maxValues) throw new FlacTooLarge();
    const subs: Float64Array[] = [];
    for (let c = 0; c < nch; c++) {
      // The side channel carries one more bit.
      const side = (chan === 8 && c === 1) || (chan === 9 && c === 0) || (chan === 10 && c === 1);
      subs.push(subframe(r, block, bps + (side ? 1 : 0)));
    }
    if (chan >= 8) {
      const [a, b] = subs;
      for (let i = 0; i < block; i++) {
        if (chan === 8) b[i] = a[i] - b[i];
        else if (chan === 9) a[i] = a[i] + b[i];
        else {
          const side = b[i], mid = a[i] * 2 + (Math.abs(side) % 2);
          // (mid ± side) / 2, rounding towards -∞ as FLAC's >> 1 does.
          a[i] = Math.floor((mid + side) / 2);
          b[i] = Math.floor((mid - side) / 2);
        }
      }
    }
    // A last frame can run past the declared total; keep the declared length.
    const keep = info.total ? Math.min(block, info.total - frames) : block;
    if (frames + keep > out[0].length) out = out.map((x) => { const y = new Int32Array(Math.max(frames + keep, x.length * 2)); y.set(x); return y; });
    for (let c = 0; c < nch; c++) out[c].set(subs[c].subarray(0, keep), frames);
    frames += keep;
    r.align();
    r.bits(16); // CRC-16
  }
  return { sampleRate: info.rate, channels: info.channels, bitsPerSample: info.bps, samples: out.map((x) => x.slice(0, frames)) };
}

function subframe(r: Bits, block: number, bps: number): Float64Array {
  if (r.bits(1)) throw new Error('FLAC 서브프레임이 잘못되었습니다');
  const type = r.bits(6);
  let wasted = 0;
  if (r.bits(1)) wasted = r.unary() + 1;
  const n = bps - wasted;
  const s = new Float64Array(block);
  if (type === 0) s.fill(r.signed(n));
  else if (type === 1) for (let i = 0; i < block; i++) s[i] = r.signed(n);
  else if (type >= 8 && type <= 12) {
    const order = type - 8;
    if (order > block) throw new Error('FLAC 예측 차수가 잘못되었습니다');
    for (let i = 0; i < order; i++) s[i] = r.signed(n);
    residual(r, block, order, s);
    for (let i = order; i < block; i++) {
      const p = order === 0 ? 0 : order === 1 ? s[i - 1] : order === 2 ? 2 * s[i - 1] - s[i - 2]
        : order === 3 ? 3 * s[i - 1] - 3 * s[i - 2] + s[i - 3] : 4 * s[i - 1] - 6 * s[i - 2] + 4 * s[i - 3] - s[i - 4];
      s[i] += p;
    }
  } else if (type >= 32) {
    const order = type - 31;
    if (order > block) throw new Error('FLAC 예측 차수가 잘못되었습니다');
    for (let i = 0; i < order; i++) s[i] = r.signed(n);
    const precision = r.bits(4) + 1;
    if (precision === 16) throw new Error('FLAC 계수 정밀도가 잘못되었습니다');
    const shift = r.signed(5);
    if (shift < 0) throw new Error('FLAC 계수 이동이 잘못되었습니다');
    const coefs: number[] = [];
    for (let i = 0; i < order; i++) coefs.push(r.signed(precision));
    residual(r, block, order, s);
    const div = 2 ** shift;
    for (let i = order; i < block; i++) {
      let sum = 0;
      for (let j = 0; j < order; j++) sum += coefs[j] * s[i - 1 - j];
      s[i] += Math.floor(sum / div);
    }
  } else throw new Error('FLAC 서브프레임 형식이 잘못되었습니다');
  if (wasted) for (let i = 0; i < block; i++) s[i] *= 2 ** wasted;
  return s;
}

/** Partitioned Rice residual, written into `s` after the warm-up samples. */
function residual(r: Bits, block: number, order: number, s: Float64Array) {
  const method = r.bits(2);
  if (method > 1) throw new Error('FLAC 잔차 형식이 잘못되었습니다');
  const paramBits = method === 0 ? 4 : 5, escape = method === 0 ? 15 : 31;
  const partOrder = r.bits(4);
  const parts = 1 << partOrder;
  if (block % parts || (block >> partOrder) < order) throw new Error('FLAC 잔차 분할이 잘못되었습니다');
  let i = order;
  for (let p = 0; p < parts; p++) {
    const count = (block >> partOrder) - (p === 0 ? order : 0);
    const k = r.bits(paramBits);
    if (k === escape) {
      const raw = r.bits(5);
      for (let j = 0; j < count; j++) s[i++] = r.signed(raw);
    } else {
      for (let j = 0; j < count; j++) {
        const u = r.unary() * 2 ** k + r.bits(k);
        s[i++] = u % 2 ? -(u + 1) / 2 : u / 2;
      }
    }
  }
}

/** The WAV channel masks of FLAC's channel orders (1–8 channels). */
const MASKS = [0, 0x4, 0x3, 0x7, 0x33, 0x37, 0x3f, 0x70f, 0x63f];

/** The size of the WAV `wavFromFlac` writes for `audio`. */
export function wavSize(channels: number, bitsPerSample: number, frames: number): number {
  const width = bitsPerSample <= 16 ? 2 : bitsPerSample <= 24 ? 3 : 4;
  const extensible = channels > 2 || width > 2;
  const data = frames * channels * width;
  return (extensible ? 68 : 44) + data + (data & 1);
}

/**
 * A PCM WAV of decoded FLAC: 16-, 24- or 32-bit integer samples (the source widened, never rounded),
 * WAVE_FORMAT_EXTENSIBLE past two channels or 16 bits, as Windows expects.
 */
export function wavFromFlac(a: FlacAudio): Uint8Array<ArrayBuffer> {
  const width = a.bitsPerSample <= 16 ? 2 : a.bitsPerSample <= 24 ? 3 : 4;
  const shift = width * 8 - a.bitsPerSample;
  const frames = a.samples[0]?.length ?? 0;
  const extensible = a.channels > 2 || width > 2;
  const data = frames * a.channels * width;
  const head = extensible ? 68 : 44;
  const buf = new ArrayBuffer(head + data + (data & 1));
  const v = new DataView(buf);
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, buf.byteLength - 8, true); str(8, 'WAVEfmt ');
  v.setUint32(16, extensible ? 40 : 16, true);
  v.setUint16(20, extensible ? 0xfffe : 1, true);
  v.setUint16(22, a.channels, true);
  v.setUint32(24, a.sampleRate, true);
  v.setUint32(28, a.sampleRate * a.channels * width, true);
  v.setUint16(32, a.channels * width, true);
  v.setUint16(34, width * 8, true);
  if (extensible) {
    v.setUint16(36, 22, true);
    v.setUint16(38, a.bitsPerSample, true);
    v.setUint32(40, MASKS[a.channels] ?? 0, true);
    // KSDATAFORMAT_SUBTYPE_PCM 00000001-0000-0010-8000-00aa00389b71
    [1, 0, 0, 0, 0, 0, 0x10, 0, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71].forEach((b, i) => v.setUint8(44 + i, b));
  }
  str(head - 8, 'data'); v.setUint32(head - 4, data, true);
  let o = head;
  const mul = 2 ** shift;
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < a.channels; c++) {
      const s = a.samples[c][f] * mul;
      if (width === 2) v.setInt16(o, s, true);
      else if (width === 4) v.setInt32(o, s, true);
      else { v.setUint8(o, s & 0xff); v.setUint8(o + 1, (s >> 8) & 0xff); v.setUint8(o + 2, (s >> 16) & 0xff); }
      o += width;
    }
  }
  return new Uint8Array(buf);
}

/**
 * The WAV copy of FLAC `data`, or null when it would not fit in `budget` bytes (the clip then keeps its
 * FLAC bytes, so a deck with a lot of audio still saves). Empty or malformed FLAC, or FLAC without a
 * single sample, throws: the export stops rather than write a clip that can't play.
 */
export function flacAsWav(data: Uint8Array, budget = MAX_CONVERTED_AUDIO): Uint8Array<ArrayBuffer> | null {
  if (!data.length) throw new Error('FLAC 오디오에 데이터가 없습니다');
  let audio: FlacAudio;
  try {
    // Even the smallest PCM word takes two bytes.
    audio = decodeFlac(data, Math.floor(budget / 2));
  } catch (e) {
    if (e instanceof FlacTooLarge) return null;
    throw e;
  }
  const frames = audio.samples[0]?.length ?? 0;
  if (!frames) throw new Error('FLAC 오디오에 소리가 없습니다');
  if (wavSize(audio.channels, audio.bitsPerSample, frames) > budget) return null;
  return wavFromFlac(audio);
}

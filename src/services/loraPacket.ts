/**
 * PAVE LoRa packet v1 — pure codec (no Tauri imports).
 *
 * Framed binary, big-endian. Designed for the 2400 bps air rate: tiny payload,
 * self-syncing, CRC-checked so a dropped/garbage byte can't corrupt the stream.
 *
 *   Frame:
 *     [0]            0xAA  SYNC0
 *     [1]            0x55  SYNC1
 *     [2]            TYPE   (0x01 = detection, 0x02 = heartbeat)
 *     [3]            LEN    (payload length in bytes)
 *     [4 .. 4+LEN-1] PAYLOAD
 *     [4+LEN]        CRC8   (poly 0x07, init 0x00, no reflection, no final XOR,
 *                           computed over bytes [TYPE, LEN, PAYLOAD])
 *
 *   Detection payload (LEN = 13):
 *     seq      u8     rolling 0..255 (packet-loss tracking)
 *     track_id u16    victim track id (BoT-SORT id from the edge)
 *     lat      i32    latitude  in degrees * 1e7
 *     lon      i32    longitude in degrees * 1e7
 *     conf     u8     confidence * 255  (RX divides by 255)
 *     flags    u8     bit0 = confirmed; bits1-7 reserved
 *
 *   Heartbeat payload (LEN = 3):
 *     seq  u8
 *     batt u8     drone battery %
 *     sats u8     GPS satellite count (0 = no fix)
 *
 * The receiver timestamps detections on arrival (no ts on the wire in v1).
 *
 * This module is shared verbatim (by intent) with the Python sender at
 * tools/lora-sender/pave_lora_packet.py — both implement the same v1 spec.
 */

export const SYNC0 = 0xaa;
export const SYNC1 = 0x55;

export const TYPE_DETECTION = 0x01;
export const TYPE_HEARTBEAT = 0x02;

export const DETECTION_LEN = 13;
export const HEARTBEAT_LEN = 3;

/** Header (SYNC0 SYNC1 TYPE LEN) + CRC8 overhead around the payload. */
const FRAME_OVERHEAD = 5;

/**
 * Upper bound on the rolling accumulator. A stream of pure garbage that never
 * yields a valid frame must not grow the buffer without bound. 4 KiB is far
 * larger than any single v1 frame (max 4 + 255 + 1 = 260 bytes).
 */
const MAX_BUFFER_BYTES = 4096;

/**
 * CRC-8 with polynomial 0x07, init 0x00, no input/output reflection, no final
 * XOR. Computed over the supplied bytes (for a frame: [TYPE, LEN, PAYLOAD]).
 */
export function crc8(bytes: Uint8Array): number {
  let crc = 0x00;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) {
      if (crc & 0x80) {
        crc = ((crc << 1) ^ 0x07) & 0xff;
      } else {
        crc = (crc << 1) & 0xff;
      }
    }
  }
  return crc & 0xff;
}

export type LoRaDetection = {
  /** Rolling sequence number 0..255 (used for packet-loss tracking). */
  seq: number;
  /** Victim track id (BoT-SORT id from the edge). */
  trackId: number;
  /** Latitude in degrees (decoded from i32 deg*1e7). */
  lat: number;
  /** Longitude in degrees (decoded from i32 deg*1e7). */
  lon: number;
  /** Detection confidence in [0, 1] (decoded from u8 / 255). */
  conf: number;
  /** flags bit0. */
  confirmed: boolean;
};

export type LoRaHeartbeat = {
  /** Rolling sequence number 0..255. */
  seq: number;
  /** Drone battery percentage 0..255. */
  batt: number;
  /** GPS satellite count (0 = no fix). */
  sats: number;
};

export type LoRaFrame =
  | { type: "detection"; detection: LoRaDetection }
  | { type: "heartbeat"; heartbeat: LoRaHeartbeat };

/**
 * Decode a detection payload (exactly {@link DETECTION_LEN} bytes, big-endian).
 * Throws if the payload length is wrong — callers that decode framed bytes have
 * already validated LEN, so this only fires on programmer error.
 */
export function decodeDetection(payload: Uint8Array): LoRaDetection {
  if (payload.length !== DETECTION_LEN) {
    throw new Error(`detection payload must be ${DETECTION_LEN} bytes, got ${payload.length}`);
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const seq = view.getUint8(0);
  const trackId = view.getUint16(1, false);
  const lat = view.getInt32(3, false) / 1e7;
  const lon = view.getInt32(7, false) / 1e7;
  const conf = view.getUint8(11) / 255;
  const flags = view.getUint8(12);
  return { seq, trackId, lat, lon, conf, confirmed: (flags & 0x01) !== 0 };
}

/**
 * Decode a heartbeat payload (exactly {@link HEARTBEAT_LEN} bytes).
 */
export function decodeHeartbeat(payload: Uint8Array): LoRaHeartbeat {
  if (payload.length !== HEARTBEAT_LEN) {
    throw new Error(`heartbeat payload must be ${HEARTBEAT_LEN} bytes, got ${payload.length}`);
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  return {
    seq: view.getUint8(0),
    batt: view.getUint8(1),
    sats: view.getUint8(2),
  };
}

/** Wrap a payload in the v1 frame (sync word + type + len + crc8). */
function buildFrame(type: number, payload: Uint8Array): Uint8Array {
  const len = payload.length;
  const out = new Uint8Array(FRAME_OVERHEAD - 1 + len + 1);
  out[0] = SYNC0;
  out[1] = SYNC1;
  out[2] = type & 0xff;
  out[3] = len & 0xff;
  out.set(payload, 4);
  // CRC8 over [TYPE, LEN, PAYLOAD] = bytes at indices 2 .. 3+len inclusive.
  out[4 + len] = crc8(out.subarray(2, 4 + len));
  return out;
}

/**
 * Encode a detection into a complete framed packet. Mirrors the Python sender so
 * an encode here decodes byte-identically there and vice-versa. `conf` is
 * clamped to [0, 1]; `lat`/`lon` are rounded to deg*1e7.
 */
export function encodeDetection(detection: LoRaDetection): Uint8Array {
  const payload = new Uint8Array(DETECTION_LEN);
  const view = new DataView(payload.buffer);
  view.setUint8(0, detection.seq & 0xff);
  view.setUint16(1, detection.trackId & 0xffff, false);
  view.setInt32(3, Math.round(detection.lat * 1e7), false);
  view.setInt32(7, Math.round(detection.lon * 1e7), false);
  const confByte = Math.max(0, Math.min(255, Math.round(detection.conf * 255)));
  view.setUint8(11, confByte);
  view.setUint8(12, detection.confirmed ? 0x01 : 0x00);
  return buildFrame(TYPE_DETECTION, payload);
}

/**
 * Encode a heartbeat into a complete framed packet.
 */
export function encodeHeartbeat(heartbeat: LoRaHeartbeat): Uint8Array {
  const payload = new Uint8Array(HEARTBEAT_LEN);
  payload[0] = heartbeat.seq & 0xff;
  payload[1] = heartbeat.batt & 0xff;
  payload[2] = heartbeat.sats & 0xff;
  return buildFrame(TYPE_HEARTBEAT, payload);
}

/**
 * Streaming frame parser. Maintains a rolling byte accumulator; {@link push}
 * appends a chunk and returns every complete, CRC-valid frame it can now decode.
 *
 * Algorithm (per the v1 spec):
 *  - scan for the 0xAA 0x55 sync word;
 *  - once synced, wait until at least 4 + LEN + 1 bytes are buffered;
 *  - verify CRC8 over [TYPE, LEN, PAYLOAD];
 *  - on success, emit the frame and consume its bytes;
 *  - on CRC failure or a non-sync byte, advance exactly ONE byte and resync.
 *
 * This tolerates and skips arbitrary inter-frame garbage (the E22's trailing
 * RSSI byte, addressing bytes, line noise).
 */
export class LoRaFrameParser {
  private buffer: Uint8Array = new Uint8Array(0);

  /** Drop all buffered bytes (e.g. after a port reopen). */
  reset(): void {
    this.buffer = new Uint8Array(0);
  }

  /** Number of bytes currently buffered awaiting more data. */
  get pending(): number {
    return this.buffer.length;
  }

  /**
   * Append `chunk` to the accumulator and return all frames that are now
   * complete and valid. Incomplete trailing bytes are retained for the next call.
   */
  push(chunk: Uint8Array): LoRaFrame[] {
    if (chunk.length > 0) {
      if (this.buffer.length === 0) {
        // Copy so we own the bytes regardless of the caller's buffer lifetime.
        this.buffer = chunk.slice();
      } else {
        const combined = new Uint8Array(this.buffer.length + chunk.length);
        combined.set(this.buffer, 0);
        combined.set(chunk, this.buffer.length);
        this.buffer = combined;
      }
    }

    const frames: LoRaFrame[] = [];
    let consumed = 0;

    while (true) {
      const remaining = this.buffer.length - consumed;
      // Need at least the sync word to decide anything.
      if (remaining < 2) break;

      if (this.buffer[consumed] !== SYNC0 || this.buffer[consumed + 1] !== SYNC1) {
        consumed += 1; // bad sync — advance exactly one byte and rescan
        continue;
      }

      // Synced on AA 55. Need the full header to read LEN.
      if (remaining < 4) break;
      const type = this.buffer[consumed + 2];
      const len = this.buffer[consumed + 3];
      const frameLen = 4 + len + 1;
      if (remaining < frameLen) break; // wait for the full frame + CRC byte

      const crcGot = this.buffer[consumed + 4 + len];
      const crcCalc = crc8(this.buffer.subarray(consumed + 2, consumed + 4 + len));
      if (crcCalc !== crcGot) {
        consumed += 1; // CRC fail (likely a false sync) — advance one byte
        continue;
      }

      const payload = this.buffer.subarray(consumed + 4, consumed + 4 + len);
      const decoded = decodeFrame(type, payload);
      if (decoded) frames.push(decoded);
      // Framing was valid; consume the whole frame even if the type is unknown.
      consumed += frameLen;
    }

    // Retain the unconsumed tail; compact to bound memory.
    this.buffer = consumed > 0 ? this.buffer.slice(consumed) : this.buffer;
    if (this.buffer.length > MAX_BUFFER_BYTES) {
      this.buffer = this.buffer.slice(this.buffer.length - MAX_BUFFER_BYTES);
    }

    return frames;
  }
}

/** Decode a validated (CRC-checked) payload by type. Unknown types → null. */
function decodeFrame(type: number, payload: Uint8Array): LoRaFrame | null {
  if (type === TYPE_DETECTION) {
    if (payload.length !== DETECTION_LEN) return null;
    return { type: "detection", detection: decodeDetection(payload) };
  }
  if (type === TYPE_HEARTBEAT) {
    if (payload.length !== HEARTBEAT_LEN) return null;
    return { type: "heartbeat", heartbeat: decodeHeartbeat(payload) };
  }
  return null;
}

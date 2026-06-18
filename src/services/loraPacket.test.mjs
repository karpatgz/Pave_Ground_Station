/**
 * Self-contained codec test for PAVE LoRa packet v1.
 *
 * Run (Node 22.6+ strips TS type annotations natively; Node 23.6+/24 needs no
 * flag — this repo runs Node 24):
 *
 *   node src/services/loraPacket.test.mjs
 *
 * Or, on Node 22.6–23.5:
 *
 *   node --experimental-strip-types src/services/loraPacket.test.mjs
 *
 * Exits non-zero (and prints the failing case) if any assertion fails.
 */
import assert from "node:assert/strict";
import {
  crc8,
  encodeDetection,
  encodeHeartbeat,
  decodeDetection,
  decodeHeartbeat,
  LoRaFrameParser,
  SYNC0,
  SYNC1,
  TYPE_DETECTION,
  TYPE_HEARTBEAT,
} from "./loraPacket.ts";

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");

// ---------------------------------------------------------------------------
// 1. Detection encode -> parse roundtrip
// ---------------------------------------------------------------------------
test("detection encode -> parse roundtrip", () => {
  const det = { seq: 12, trackId: 1024, lat: 35.247, lon: 33.023, conf: 0.5, confirmed: false };
  const frame = encodeDetection(det);
  const parser = new LoRaFrameParser();
  const out = parser.push(frame);
  assert.equal(out.length, 1);
  assert.equal(out[0].type, "detection");
  const d = out[0].detection;
  assert.equal(d.seq, 12);
  assert.equal(d.trackId, 1024);
  // lat/lon are quantized to deg*1e7, so compare within half a quantum.
  assert.ok(Math.abs(d.lat - 35.247) < 1e-7);
  assert.ok(Math.abs(d.lon - 33.023) < 1e-7);
  assert.ok(Math.abs(d.conf - Math.round(0.5 * 255) / 255) < 1e-9);
  assert.equal(d.confirmed, false);
});

// ---------------------------------------------------------------------------
// 2. Heartbeat encode -> parse roundtrip
// ---------------------------------------------------------------------------
test("heartbeat encode -> parse roundtrip", () => {
  const hb = { seq: 200, batt: 87, sats: 9 };
  const frame = encodeHeartbeat(hb);
  assert.equal(frame.length, 8); // 4 header + 3 payload + 1 crc
  const parser = new LoRaFrameParser();
  const out = parser.push(frame);
  assert.equal(out.length, 1);
  assert.equal(out[0].type, "heartbeat");
  assert.deepEqual(out[0].heartbeat, { seq: 200, batt: 87, sats: 9 });
});

// ---------------------------------------------------------------------------
// 3. Cross-check vector (MUST match the Python sender byte-for-byte)
//    seq=7, track_id=42, lat=39.9255330, lon=32.8662870, conf=0.92, confirmed=true
//    lat*1e7 = 399255330 = 0x17CC2722
//    lon*1e7 = 328662870 = 0x1396FF56
//    conf byte = round(0.92*255) = 235 = 0xEB
//    flags = 0x01
// ---------------------------------------------------------------------------
test("cross-check vector exact bytes", () => {
  const det = { seq: 7, trackId: 42, lat: 39.925533, lon: 32.866287, conf: 0.92, confirmed: true };
  const frame = encodeDetection(det);

  // Exact, deterministic byte layout (everything except CRC is fixed by spec).
  const expectedPrefix = [
    SYNC0, // 0xAA
    SYNC1, // 0x55
    TYPE_DETECTION, // 0x01
    0x0d, // LEN = 13
    0x07, // seq
    0x00, 0x2a, // track_id = 42
    0x17, 0xcc, 0x27, 0x22, // lat = 399255330
    0x13, 0x96, 0xff, 0x56, // lon = 328662870
    0xeb, // conf = 235
    0x01, // flags = confirmed
  ];
  assert.equal(frame.length, expectedPrefix.length + 1, `frame=${hex(frame)}`);
  assert.deepEqual(Array.from(frame.subarray(0, expectedPrefix.length)), expectedPrefix, `frame=${hex(frame)}`);

  // CRC8 over [TYPE, LEN, PAYLOAD] (indices 2..17), checked against byte 18.
  const crcInput = frame.subarray(2, frame.length - 1);
  assert.equal(frame[frame.length - 1], crc8(crcInput), `crc mismatch, frame=${hex(frame)}`);

  // Canonical full 18-byte frame agreed with the Python sender (CRC8 = 0xE4).
  const canonical = [
    0xaa, 0x55, 0x01, 0x0d, 0x07, 0x00, 0x2a, 0x17, 0xcc, 0x27,
    0x22, 0x13, 0x96, 0xff, 0x56, 0xeb, 0x01, 0xe4,
  ];
  assert.deepEqual(Array.from(frame), canonical, `frame=${hex(frame)} expected=${hex(Uint8Array.from(canonical))}`);

  // And it must decode back to the exact input.
  const parser = new LoRaFrameParser();
  const out = parser.push(frame);
  assert.equal(out.length, 1);
  const d = out[0].detection;
  assert.equal(d.seq, 7);
  assert.equal(d.trackId, 42);
  assert.equal(Math.round(d.lat * 1e7), 399255330);
  assert.equal(Math.round(d.lon * 1e7), 328662870);
  assert.equal(Math.round(d.conf * 255), 235);
  assert.equal(d.confirmed, true);
});

// ---------------------------------------------------------------------------
// 4. Resync past injected garbage: leading noise, a trailing RSSI byte after
//    each frame, a partial frame split across chunks, and a corrupted (bad CRC)
//    frame in the middle.
// ---------------------------------------------------------------------------
test("resync past garbage / RSSI / partial / bad CRC", () => {
  const detA = encodeDetection({ seq: 1, trackId: 10, lat: 39.9, lon: 32.8, conf: 0.7, confirmed: true });
  const detB = encodeDetection({ seq: 2, trackId: 11, lat: 39.91, lon: 32.81, conf: 0.3, confirmed: false });
  const hb = encodeHeartbeat({ seq: 3, batt: 50, sats: 7 });

  // A frame whose CRC has been corrupted — the parser must drop it and resync.
  const corrupt = encodeDetection({ seq: 9, trackId: 99, lat: 1, lon: 1, conf: 0.5, confirmed: false });
  corrupt[corrupt.length - 1] ^= 0xff; // wreck the CRC

  const garbage = (...vals) => Uint8Array.from(vals);

  const parser = new LoRaFrameParser();
  const collected = [];

  // Chunk 1: leading line noise, then detA, then a trailing E22 RSSI byte.
  collected.push(...parser.push(garbage(0x00, 0x13, 0xaa, 0x99, 0xff))); // noise incl. a lone 0xAA
  collected.push(...parser.push(detA));
  collected.push(...parser.push(garbage(0xa7))); // RSSI byte after detA

  // Chunk 2: a corrupted frame (must be skipped), then addressing-ish bytes.
  collected.push(...parser.push(corrupt));
  collected.push(...parser.push(garbage(0x00, 0x01)));

  // Chunk 3: detB split across two pushes (partial frame must be retained).
  const half = Math.floor(detB.length / 2);
  collected.push(...parser.push(detB.subarray(0, half)));
  collected.push(...parser.push(detB.subarray(half)));

  // Chunk 4: RSSI byte then a heartbeat then more noise.
  collected.push(...parser.push(garbage(0xb2)));
  collected.push(...parser.push(hb));
  collected.push(...parser.push(garbage(0x55, 0xaa, 0x00)));

  // Exactly the three good frames survive, in order; the corrupt one is dropped.
  assert.equal(collected.length, 3, `got ${collected.length}: ${JSON.stringify(collected)}`);
  assert.equal(collected[0].type, "detection");
  assert.equal(collected[0].detection.trackId, 10);
  assert.equal(collected[0].detection.seq, 1);
  assert.equal(collected[1].type, "detection");
  assert.equal(collected[1].detection.trackId, 11);
  assert.equal(collected[1].detection.seq, 2);
  assert.equal(collected[2].type, "heartbeat");
  assert.equal(collected[2].heartbeat.seq, 3);
});

// ---------------------------------------------------------------------------
// 5. Multiple frames back-to-back in one chunk.
// ---------------------------------------------------------------------------
test("multiple frames in one chunk", () => {
  const a = encodeDetection({ seq: 1, trackId: 1, lat: 10, lon: 20, conf: 0.1, confirmed: false });
  const b = encodeHeartbeat({ seq: 2, batt: 100, sats: 12 });
  const c = encodeDetection({ seq: 3, trackId: 2, lat: -10, lon: -20, conf: 1.0, confirmed: true });
  const merged = new Uint8Array(a.length + b.length + c.length);
  merged.set(a, 0);
  merged.set(b, a.length);
  merged.set(c, a.length + b.length);

  const parser = new LoRaFrameParser();
  const out = parser.push(merged);
  assert.equal(out.length, 3);
  assert.equal(out[0].detection.trackId, 1);
  assert.equal(out[1].heartbeat.batt, 100);
  assert.equal(out[2].detection.confirmed, true);
  assert.ok(Math.abs(out[2].detection.lat + 10) < 1e-7);
});

// ---------------------------------------------------------------------------
// 6. Negative coordinates (i32 signedness).
// ---------------------------------------------------------------------------
test("negative lat/lon roundtrip", () => {
  const det = { seq: 0, trackId: 65535, lat: -33.8688, lon: -151.2093, conf: 0.0, confirmed: true };
  const out = new LoRaFrameParser().push(encodeDetection(det));
  assert.equal(out.length, 1);
  assert.equal(out[0].detection.trackId, 65535);
  assert.ok(Math.abs(out[0].detection.lat + 33.8688) < 1e-7);
  assert.ok(Math.abs(out[0].detection.lon + 151.2093) < 1e-7);
});

// ---------------------------------------------------------------------------
// 7. crc8 known reference values.
// ---------------------------------------------------------------------------
test("crc8 reference values", () => {
  // CRC-8/SMBUS (poly 0x07, init 0x00): "123456789" -> 0xF4.
  const check = new TextEncoder().encode("123456789");
  assert.equal(crc8(check), 0xf4);
  assert.equal(crc8(new Uint8Array([])), 0x00);
});

// Standalone decode helpers operate on raw payloads.
test("decode helpers on raw payloads", () => {
  const frame = encodeDetection({ seq: 5, trackId: 7, lat: 1.23, lon: 4.56, conf: 0.8, confirmed: true });
  const payload = frame.subarray(4, 4 + 13);
  const d = decodeDetection(payload);
  assert.equal(d.seq, 5);
  assert.equal(d.confirmed, true);

  const hbFrame = encodeHeartbeat({ seq: 1, batt: 42, sats: 3 });
  const hb = decodeHeartbeat(hbFrame.subarray(4, 4 + 3));
  assert.equal(hb.batt, 42);

  // sanity: these constants exist and are the values we expect.
  assert.equal(TYPE_HEARTBEAT, 0x02);
});

if (process.exitCode) {
  console.error(`\n${passed} passed, but at least one test FAILED.`);
} else {
  console.log(`\nAll ${passed} tests passed.`);
}

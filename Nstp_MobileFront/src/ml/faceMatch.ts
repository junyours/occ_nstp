export const FACE_ATTENDANCE_POLICY='frontal-identity-margin-v2';
// src/ml/faceMatch.ts
// On-device matching + compact (int16) embedding codec.
import type { FacePose } from "../types/face";

/**
 * Cosine-similarity threshold for OFFLINE matching.
 * Set this to your server's threshold + a small margin (0.02–0.05),
 * because offline results are only provisional until the server re-verifies.
 */
export const OFFLINE_MATCH_THRESHOLD = 0.78;

const SCALE = 32767;

const b64encode = (s: string): string => (globalThis as any).btoa(s);
const b64decode = (s: string): string => (globalThis as any).atob(s);

export function normalize(v: Float32Array): Float32Array {
  if (v.length !== 192 || Array.from(v).some(value => !Number.isFinite(value))) throw new Error('Invalid face template. Re-download or register your face again.');
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  if (!Number.isFinite(s) || s <= 1e-8) throw new Error('Empty face template. Register your face again.');
  const n = Math.sqrt(s);
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

/** 192 floats -> 384 bytes -> 512 base64 chars (near-lossless for unit vectors). */
export function encodeEmbedding(v: Float32Array): string {
  v = normalize(v);
  const i16 = new Int16Array(v.length);
  for (let i = 0; i < v.length; i++) {
    i16[i] = Math.max(-SCALE, Math.min(SCALE, Math.round(v[i] * SCALE)));
  }
  const bytes = new Uint8Array(i16.buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return b64encode(bin);
}

export function decodeEmbedding(b64: string): Float32Array {
  if (b64.length !== 512 || !/^[A-Za-z0-9+/]+$/.test(b64)) throw new Error('Invalid saved face template. Re-download it online.');
  const bin = b64decode(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const i16 = new Int16Array(bytes.buffer);
  const out = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i++) out[i] = i16[i] / SCALE;
  return normalize(out);
}

export function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return -1;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot; // both are L2-normalised
}

export function matchTemplate(
  probe: Float32Array,
  poses: Record<FacePose, Float32Array>,
): { score: number; pose: FacePose } {
  probe = normalize(probe);
  // Attendance captures a frontal probe. Side references must still be valid,
  // but a natural side turn must not lower an exact frontal self-match.
  const references = (['front','left','right'] as FacePose[]).map(pose => normalize(poses[pose]));
  return {score:cosine(probe,references[0]),pose:'front'};
}

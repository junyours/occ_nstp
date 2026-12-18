import {consistentEmbedding} from './faceLiveness';
import {REGISTRATION_HOLD_MS} from './registrationHold';
// The hook additionally requires uninterrupted same-face/pose tracking and a recent observation.
export const REGISTRATION_SAMPLE_MAX_AGE_MS = 3000;

/** Three spread-out captures during each short, continuously tracked pose hold. */
export class RegistrationSamples {
  private scope = '';
  private samples: Float32Array[] = [];
  private candidate: Float32Array | null = null;
  private lastCaptureAt = 0;
  private inFlight = false;
  private taken = false;
  private readonly offsets = [300, 600, 900];

  get count(): number { return this.samples.length; }

  reset(scope: string): void {
    this.scope = scope;
    this.samples = [];
    this.candidate = null;
    this.lastCaptureAt = 0;
    this.inFlight = false;
    this.taken = false;
  }

  begin(scope: string, elapsedMs: number, now: number): boolean {
    if (scope !== this.scope) this.reset(scope);
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || !Number.isFinite(now) ||
        this.inFlight || this.taken) return false;
    const ready = this.samples.length < 3
      ? elapsedMs >= this.offsets[this.samples.length]
      : now >= this.lastCaptureAt && now - this.lastCaptureAt > REGISTRATION_SAMPLE_MAX_AGE_MS;
    if (!ready) return false;
    this.inFlight = true;
    return true;
  }

  add(scope: string, sample: Float32Array, capturedAt: number): void {
    // A late response must not contaminate another owner, pose or hold epoch.
    if (scope !== this.scope || !this.inFlight || this.taken) return;
    try {
      if (!Number.isFinite(capturedAt) || capturedAt < this.lastCaptureAt)
        throw new Error('Invalid face capture time. Hold still and retry.');
      const next = this.samples.length >= 3 ? this.samples.slice(1) : [...this.samples];
      const candidate = consistentEmbedding(next, sample);
      this.samples = next;
      this.candidate = candidate;
      this.lastCaptureAt = capturedAt;
    } catch (error) {
      this.samples = [];
      this.candidate = null;
      this.lastCaptureAt = 0;
      throw error;
    } finally {
      this.inFlight = false;
    }
  }

  fail(scope: string): void {
    if (scope === this.scope) this.inFlight = false;
  }

  take(scope: string, elapsedMs: number, now: number): Float32Array | null {
    if (scope !== this.scope || this.taken || this.inFlight || !this.candidate ||
        this.samples.length !== 3 || !Number.isFinite(elapsedMs) || elapsedMs < REGISTRATION_HOLD_MS ||
        !Number.isFinite(now) || now < this.lastCaptureAt || now - this.lastCaptureAt > REGISTRATION_SAMPLE_MAX_AGE_MS)
      return null;
    this.taken = true;
    return this.candidate;
  }
}

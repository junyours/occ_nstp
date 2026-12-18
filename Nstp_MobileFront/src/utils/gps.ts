import * as Location from "expo-location";

export type GPSFailureReason = "permission_denied" | "timeout" | "low_accuracy" | "unavailable" | "mocked";
export class GPSFailure extends Error {
  constructor(public reason: GPSFailureReason, public accuracy?: number) { super(reason); }
}

/** Check-in reuse is deliberately stricter than the monitor's 30-second gate. */
export const CHECK_IN_MAX_AGE_MS = 5000;
const MAX_CHECK_IN_ACCURACY_METERS = 25;

export function usableGPSFix(fix: Location.LocationObject, maxAge = 15000, now = Date.now()): boolean {
  const c = fix?.coords;
  return !!c && fix.mocked !== true && Number.isFinite(fix.timestamp) && fix.timestamp <= now + 2000 && now - fix.timestamp <= maxAge &&
    Number.isFinite(c.latitude) && Math.abs(c.latitude) <= 90 && Number.isFinite(c.longitude) && Math.abs(c.longitude) <= 180 &&
    c.accuracy != null && Number.isFinite(c.accuracy) && c.accuracy >= 0;
}

export function gpsLimits(radius?: number, target = 10, maximum = MAX_CHECK_IN_ACCURACY_METERS) {
  const requestedMaximum = Number.isFinite(maximum) && maximum > 0 ? maximum : MAX_CHECK_IN_ACCURACY_METERS;
  const ceiling = Math.min(requestedMaximum, MAX_CHECK_IN_ACCURACY_METERS);
  const max = Number.isFinite(radius) && radius! > 0 ? Math.min(ceiling, radius! / 2) : ceiling;
  const preferred = Number.isFinite(target) && target > 0 ? target : 10;
  return { target: Math.min(preferred, max), maximum: max };
}

type FixListener = { onFix: (fix: Location.LocationObject) => void; onError: () => void };
type SharedWatch = { listeners: Set<FixListener>; subscription: Location.LocationSubscription | null };
let latestFix: Location.LocationObject | null = null;
let sharedWatch: SharedWatch | null = null;

/** Feed real monitor updates into check-in acquisition without uploading them twice. */
export function rememberGPSFix(fix: Location.LocationObject): void {
  if (fix.mocked === true) latestFix = null;
  else if (usableGPSFix(fix, CHECK_IN_MAX_AGE_MS) && fix.coords.accuracy! <= MAX_CHECK_IN_ACCURACY_METERS &&
    (!latestFix || !usableGPSFix(latestFix, CHECK_IN_MAX_AGE_MS) || fix.timestamp >= latestFix.timestamp)) {
    latestFix = fix;
  }
  for (const listener of [...(sharedWatch?.listeners ?? [])]) listener.onFix(fix);
}

function subscribeToFixes(listener: FixListener): () => void {
  let stream = sharedWatch;
  const start = !stream;
  if (!stream) {
    stream = { listeners: new Set(), subscription: null };
    sharedWatch = stream;
  }
  const current = stream;
  current.listeners.add(listener);
  const fail = () => {
    if (sharedWatch === current) sharedWatch = null;
    current.subscription?.remove();
    current.subscription = null;
    for (const subscriber of [...current.listeners]) subscriber.onError();
    current.listeners.clear();
  };
  if (start) {
    try {
      void Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Highest, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: true },
        fix => { if (sharedWatch === current) rememberGPSFix(fix); },
        fail,
      ).then(subscription => {
        // Native setup can finish after the last caller has timed out.
        if (sharedWatch !== current || current.listeners.size === 0) subscription.remove();
        else current.subscription = subscription;
      }).catch(fail);
    } catch { fail(); }
  }
  return () => {
    current.listeners.delete(listener);
    if (current.listeners.size === 0) {
      if (sharedWatch === current) sharedWatch = null;
      current.subscription?.remove();
      current.subscription = null;
    }
  };
}

/**
 * Return the first fresh fix meeting the existing acceptance ceiling. A 10m
 * preferred target must not hold a valid <=25m reading until the full timeout.
 * Cache reads race a shared high-accuracy watcher, so a slow cache never stalls it.
 * Permission, service checks and native setup all fall within the caller's deadline.
 */
export async function acquireGPS(opts: { targetAccuracy?: number; maxAcceptable?: number; timeoutMs?: number; geofenceRadius?: number } = {}): Promise<Location.LocationObject> {
  const limits = gpsLimits(opts.geofenceRadius, opts.targetAccuracy ?? 10, opts.maxAcceptable ?? MAX_CHECK_IN_ACCURACY_METERS);
  const requestedTimeout = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs! : 20000;
  const timeout = Math.max(1000, Math.min(requestedTimeout, 30000));
  return new Promise((resolve, reject) => {
    let best: Location.LocationObject | null = null;
    let unsubscribe: (() => void) | undefined;
    let done = false;
    const finish = (fix?: Location.LocationObject, error?: GPSFailure) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsubscribe?.();
      if (fix) resolve(fix);
      else reject(error ?? new GPSFailure(best && usableGPSFix(best, CHECK_IN_MAX_AGE_MS) ? "low_accuracy" : "timeout", best?.coords.accuracy ?? undefined));
    };
    const timer = setTimeout(() => finish(), timeout);
    const onFix = (fix: Location.LocationObject) => {
      if (done) return;
      if (fix.mocked === true) { finish(undefined, new GPSFailure("mocked")); return; }
      if (!usableGPSFix(fix, CHECK_IN_MAX_AGE_MS)) return;
      if (fix.coords.accuracy! <= limits.maximum) { finish(fix); return; }
      if (!best || !usableGPSFix(best, CHECK_IN_MAX_AGE_MS) || fix.coords.accuracy! < best.coords.accuracy!) best = fix;
    };
    void (async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (done) return;
      if (permission.status !== "granted") { finish(undefined, new GPSFailure("permission_denied")); return; }
      const enabled = await Location.hasServicesEnabledAsync();
      if (done) return;
      if (!enabled) { finish(undefined, new GPSFailure("unavailable")); return; }

      if (latestFix) onFix(latestFix);
      if (done) return;
      unsubscribe = subscribeToFixes({ onFix, onError: () => finish(undefined, new GPSFailure("unavailable")) });
      // Also handles a synchronous callback/error while native setup starts.
      if (done) { unsubscribe(); return; }
      void Location.getLastKnownPositionAsync({ maxAge: CHECK_IN_MAX_AGE_MS, requiredAccuracy: limits.maximum })
        .then(fix => { if (!done && fix) rememberGPSFix(fix); })
        .catch(() => { /* A cache miss/failure must not abort the live watcher. */ });
    })().catch(() => finish(undefined, new GPSFailure("unavailable")));
  });
}

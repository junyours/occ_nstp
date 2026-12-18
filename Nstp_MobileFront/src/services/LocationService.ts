// src/services/LocationService.ts

import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { getAuthSnapshot } from "../lib/offline/account";
import { api } from "../api/client";
import { acquireGPS, usableGPSFix, GPSFailure, rememberGPSFix, CHECK_IN_MAX_AGE_MS } from "../utils/gps";
let foregroundSubscription: Location.LocationSubscription | null = null;
let trackingGeneration = 0;
import {shouldUploadFix,type MonitorFix} from "../utils/liveLocationPolicy";
let uploadBusy=false;
let previousUpload:{key:string;fix:MonitorFix}|undefined;
let retryUploadAt=0;
let uploadFailures=0;

const LOCATION_TASK_NAME = "BACKGROUND_LOCATION_TASK";

// ============================================================
// TUNABLES — adjust if you need different behaviour
// ============================================================
/** Preferred accuracy; a valid sample within the acceptance ceiling returns immediately. */
const TARGET_ACCURACY_METERS = 10;
/** Hard timeout (ms) for a single one-shot fix attempt */
const ONE_SHOT_TIMEOUT_MS = 20000;
/** Max accuracy (metres) we'll accept before warning the user */
const MAX_ACCEPTABLE_ACCURACY = 25;
/** Accuracy (metres) above which we DROP a background update instead of sending it */
const BACKGROUND_MIN_ACCURACY = 25;
/** How often (ms) the background task polls the GPS chip */
const BACKGROUND_TIME_INTERVAL_MS = 15000;
/** How far (m) the device must move to emit an update */
const BACKGROUND_DISTANCE_INTERVAL_M = 0;

// ============================================================
// BACKGROUND TASK — defined once, only outside Expo Go
// ============================================================
if (!__DEV__ || Platform.OS === "ios") {
  try {
    TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
      if (error) {
        console.error("Location task error:", error);
        return;
      }

      const { locations } = (data ?? {}) as { locations?: Location.LocationObject[] };
      if (!locations || locations.length === 0) return;

      // Take the most recent fix
      const location = [...locations].sort((a,b) => b.timestamp-a.timestamp)[0];
      rememberGPSFix(location);
      const { latitude, longitude, accuracy } = location.coords;

      // --- Accuracy gate ---
      if (!usableGPSFix(location, 30000) || accuracy! > BACKGROUND_MIN_ACCURACY) {
        console.log(
          `📍 Skipping low-accuracy background fix: ±${Math.round(accuracy ?? Infinity)}m`,
        );
        return;
      }

      try {
        const context=await getTrackingContext(); if (!context) return;
        const {activityId,auth}=context;

        await uploadMonitorFix(context, location);
        console.log(
          `📍 Background location sent (±${Math.round(accuracy ?? 0)}m)`,
        );
      } catch (err) {
        console.error("Failed to send background location:", err);
      }
    });
  } catch {
    console.log("Task already defined or not available in Expo Go");
  }
}

// ============================================================
// HELPERS
// ============================================================
const getTrackingContext = async () => {
  try {
    const { getItemAsync } = require("expo-secure-store");
    const [raw, auth] = await Promise.all([getItemAsync("current_activity_context"), getAuthSnapshot()]);
    const context=raw ? JSON.parse(raw) : null;
    const id=Number(context?.activityId);
    return auth && context?.owner === auth.userId && Number.isInteger(id) && id > 0 ? {activityId:id,auth} : null;
  } catch {
    return null;
  }
};



async function uploadMonitorFix(context:NonNullable<Awaited<ReturnType<typeof getTrackingContext>>>,location:Location.LocationObject){
  if(uploadBusy||Date.now()<retryUploadAt)return;
  const {auth,activityId}=context;const key=`${auth.userId}:${activityId}`;
  const fix={latitude:location.coords.latitude,longitude:location.coords.longitude,accuracy:location.coords.accuracy!,timestamp:location.timestamp};
  if(!usableGPSFix(location,30000)||!shouldUploadFix(previousUpload?.key===key?previousUpload.fix:undefined,fix,Date.now()))return;
  uploadBusy=true;
  try{
    const current=await getTrackingContext();if(!current||current.auth.token!==auth.token||current.activityId!==activityId)return;
    await api.post('/student/location/update',{latitude:fix.latitude,longitude:fix.longitude,accuracy:fix.accuracy,activity_id:activityId,location_source:'gps',captured_at:new Date(fix.timestamp).toISOString()},{headers:{Authorization:`Bearer ${auth.token}`},timeout:8000});
    uploadFailures=0;retryUploadAt=0;
    const latest=await getTrackingContext();if(latest?.auth.token===auth.token&&latest.activityId===activityId)previousUpload={key,fix};
  }catch(error:any){
    uploadFailures++;retryUploadAt=Date.now()+Math.min(60000,15000*2**Math.min(uploadFailures-1,2))+Math.random()*3000;
    if(error?.response?.data?.code==='TRACKING_ENDED')await LocationService.stopTracking();
    throw error;
  }finally{uploadBusy=false}
}

/**
 * Request foreground location permission.
 * Returns true if granted.
 */
export async function ensureForegroundPermission(): Promise<boolean> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === "granted";
  } catch {
    return false;
  }
}

/**
 * A single, cached read. Prefer `getAccurateLocation()` for check-ins.
 */
export async function getLastKnownLocation(): Promise<Location.LocationObject | null> {
  try {
    const fix = await Location.getLastKnownPositionAsync({
      maxAge: CHECK_IN_MAX_AGE_MS,
      requiredAccuracy: MAX_ACCEPTABLE_ACCURACY,
    });
    if (!fix || !usableGPSFix(fix, CHECK_IN_MAX_AGE_MS) || fix.coords.accuracy! > MAX_ACCEPTABLE_ACCURACY) return null;
    rememberGPSFix(fix);
    return fix;
  } catch {
    return null;
  }
}

/** Reuse a validated <=5s fix or acquire one under a shared watcher deadline. */
export async function getAccurateLocation(opts?: {
  targetAccuracy?: number; maxAcceptable?: number; timeoutMs?: number; geofenceRadius?: number;
}): Promise<
  | {ok:true; latitude:number; longitude:number; accuracy:number; timestamp:number}
  | {ok:false; reason:"permission_denied"|"timeout"|"low_accuracy"|"unavailable"|"mocked"; accuracy?:number}
> {
  try {
    const fix = await acquireGPS({targetAccuracy:TARGET_ACCURACY_METERS,maxAcceptable:MAX_ACCEPTABLE_ACCURACY,timeoutMs:ONE_SHOT_TIMEOUT_MS,...opts});
    return {ok:true,latitude:fix.coords.latitude,longitude:fix.coords.longitude,accuracy:fix.coords.accuracy!,timestamp:fix.timestamp};
  } catch (error) {
    return error instanceof GPSFailure ? {ok:false,reason:error.reason,accuracy:error.accuracy} : {ok:false,reason:"unavailable"};
  }
}

/**
 * A human-readable message for a failed `getAccurateLocation()` result.
 */
export function describeLocationFailure(
  reason: "permission_denied" | "timeout" | "low_accuracy" | "unavailable" | "mocked",
  accuracy?: number,
): string {
  switch (reason) {
    case "mocked":
      return "Mock location detected. Turn off fake GPS and retry with a real location.";
    case "permission_denied":
      return "Location permission is required. Enable Location and Precise Location in your device settings.";
    case "timeout":
      return "Couldn't get a GPS fix in time. Move outside or near a window and try again.";
    case "low_accuracy":
      return `GPS signal is weak (±${Math.round(accuracy ?? 0)}m). Move to an open area and try again.`;
    case "unavailable":
      return "Location is unavailable. Turn on Location and Precise Location, then retry outdoors.";
  }
}

// ============================================================
// PUBLIC SERVICE
// ============================================================
export const LocationService = {
  /** One-shot accurate location. Use this for check-ins. */
  getAccurateLocation,

  /** Human-readable helper for the failure union above. */
  describeFailure: describeLocationFailure,

  /**
   * Start foreground tracking. Uses HIGH accuracy and filters out bad fixes.
   */
  startForegroundTracking: async (activityId?: number): Promise<boolean> => {
    try {
      const generation = ++trackingGeneration;
      foregroundSubscription?.remove(); foregroundSubscription=null;
      console.log("📍 Starting foreground tracking…");

      if (activityId) {
        const { setItemAsync } = require("expo-secure-store");
        const auth=await getAuthSnapshot();
        if (!auth) return false;
        await setItemAsync("current_activity_context", JSON.stringify({owner:auth.userId,activityId}));
        await setItemAsync("current_activity_id", String(activityId));
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        console.error("Foreground location permission denied");
        return false;
      }

      if(!(await Location.hasServicesEnabledAsync()))return false;
      const isWatching = await Location.hasStartedLocationUpdatesAsync(
        LOCATION_TASK_NAME,
      ).catch(() => false);

      if (isWatching) {
        console.log("📍 Tracking already active");
        return true;
      }

      if (generation !== trackingGeneration) return false;
      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Highest,
          timeInterval: 5000,
          distanceInterval: BACKGROUND_DISTANCE_INTERVAL_M,
        },
        async (location) => {
          if (generation !== trackingGeneration) return;
          rememberGPSFix(location);
          const { latitude, longitude, accuracy } = location.coords;

          // --- Accuracy gate ---
          if (!usableGPSFix(location, 30000) || accuracy! > BACKGROUND_MIN_ACCURACY) {
            console.log(
              `📍 Skipping low-accuracy fix: ±${Math.round(accuracy ?? Infinity)}m`,
            );
            return;
          }

          try {
            const context=await getTrackingContext();
            if (!context || generation !== trackingGeneration) return;
            const {activityId:storedActivityId,auth}=context;

            await uploadMonitorFix(context, location);
            console.log(
              `📍 Location updated (±${Math.round(accuracy ?? 0)}m)`,
            );
          } catch (error) {
            console.error("Failed to send location:", error);
          }
        },
      );

      if (generation !== trackingGeneration) { subscription.remove(); return false; }
      foregroundSubscription=subscription;
      console.log("✅ Foreground tracking started");
      return true;
    } catch (error) {
      console.error("Failed to start foreground tracking:", error);
      return false;
    }
  },

  /**
   * Start background tracking (dev builds only).
   */
  startBackgroundTracking: async (activityId?: number): Promise<boolean> => {
    try {
      if (__DEV__ && Platform.OS === "android") {
        console.log("ℹ️ Background location not available in Expo Go (Android)");
        return await LocationService.startForegroundTracking(activityId);
      }

      console.log("📍 Starting background tracking…");

      if (activityId) {
        const { setItemAsync } = require("expo-secure-store");
        const auth=await getAuthSnapshot();
        if (!auth) return false;
        await setItemAsync("current_activity_context", JSON.stringify({owner:auth.userId,activityId}));
        await setItemAsync("current_activity_id", String(activityId));
      }

      if (!(await ensureForegroundPermission())) return false;
      const { status: backgroundStatus } =
        await Location.requestBackgroundPermissionsAsync();

      if (backgroundStatus !== "granted") {
        console.log(
          "Background location permission denied — using foreground tracking",
        );
        return await LocationService.startForegroundTracking(activityId);
      }

      foregroundSubscription?.remove(); foregroundSubscription=null; trackingGeneration++;
      await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
        accuracy: Location.Accuracy.Highest,
        timeInterval: BACKGROUND_TIME_INTERVAL_MS,
        distanceInterval: BACKGROUND_DISTANCE_INTERVAL_M,
        foregroundService: {
          notificationTitle: "NSTP Location Tracking",
          notificationBody: "Tracking your location for attendance…",
          notificationColor: "#D4AF37",
        },
        showsBackgroundLocationIndicator: true,
        pausesUpdatesAutomatically: false,
      });

      console.log("✅ Background tracking started");
      return true;
    } catch (error) {
      console.error("Failed to start background tracking:", error);
      return await LocationService.startForegroundTracking(activityId);
    }
  },

  stopTracking: async (): Promise<void> => {
    trackingGeneration++; previousUpload=undefined;retryUploadAt=0;uploadFailures=0; foregroundSubscription?.remove(); foregroundSubscription=null;
    try {
      const isRegistered = await TaskManager.isTaskRegisteredAsync(
        LOCATION_TASK_NAME,
      ).catch(() => false);
      if (isRegistered) {
        await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
      }
      console.log("🛑 Location tracking stopped");
    } catch (error) {
      console.error("Failed to stop tracking:", error);
    }
  },

  /**
   * Simple one-shot. Kept for backwards compatibility.
   * @deprecated use getAccurateLocation()
   */
  getCurrentLocation: async (): Promise<Location.LocationObject | null> => {
    try { return await acquireGPS(); } catch { return null; }
  },

  isTrackingActive: async (): Promise<boolean> => {
    if (foregroundSubscription) return true;
    try {
      const isRegistered = await TaskManager.isTaskRegisteredAsync(
        LOCATION_TASK_NAME,
      ).catch(() => false);
      if (isRegistered) {
        return await Location.hasStartedLocationUpdatesAsync(
          LOCATION_TASK_NAME,
        ).catch(() => false);
      }
      return false;
    } catch {
      return false;
    }
  },

  clearCurrentActivity: async (): Promise<void> => {
    try {
      await LocationService.stopTracking();
      const { deleteItemAsync } = require("expo-secure-store");
      await deleteItemAsync("current_activity_id");
      await deleteItemAsync("current_activity_context");
      console.log("✅ Cleared current activity");
    } catch (error) {
      console.error("Failed to clear activity:", error);
    }
  },
};

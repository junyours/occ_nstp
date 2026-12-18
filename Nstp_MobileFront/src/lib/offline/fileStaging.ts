// src/lib/offline/fileStaging.ts
import * as FileSystem from "expo-file-system/legacy";

const STAGING_DIR = `${FileSystem.documentDirectory}offline_queue/`;

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(STAGING_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(STAGING_DIR, { intermediates: true });
  }
}

/**
 * Copy a file into the persistent staging directory so it survives
 * app restarts and OS cache purges.
 *
 * Returns the new permanent URI, or the original URI if staging fails.
 */
export async function stageFile(
  sourceUri: string,
  preferredName?: string,
): Promise<string> {
  try {
    await ensureDir();

    const ext = sourceUri.includes(".")
      ? sourceUri.split(".").pop()?.split("?")[0] || "bin"
      : "bin";
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const safeName = preferredName
      ? preferredName.replace(/[^a-zA-Z0-9._-]/g, "_")
      : unique;
    const dest = `${STAGING_DIR}${safeName}`;

    await FileSystem.copyAsync({ from: sourceUri, to: dest });
    return dest;
  } catch (e) {
    console.warn("[fileStaging] stageFile failed:", e);
    return sourceUri;
  }
}

/**
 * Delete a staged file. Safe to call if the file doesn't exist.
 */
export async function unstageFile(uri: string): Promise<void> {
  try {
    if (!uri.startsWith(STAGING_DIR)) return; // only delete files we staged
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists) {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    }
  } catch (e) {
    console.warn("[fileStaging] unstageFile failed:", e);
  }
}

/**
 * Purge any staged files no longer referenced by the outbox.
 * Call this after successful syncs to keep the directory tidy.
 */
export async function purgeOrphanedStagedFiles(
  stillReferencedUris: string[],
): Promise<number> {
  try {
    await ensureDir();
    const files = await FileSystem.readDirectoryAsync(STAGING_DIR);
    let deleted = 0;

    for (const file of files) {
      const uri = `${STAGING_DIR}${file}`;
      if (!stillReferencedUris.includes(uri)) {
        await FileSystem.deleteAsync(uri, { idempotent: true });
        deleted++;
      }
    }
    return deleted;
  } catch (e) {
    console.warn("[fileStaging] purge failed:", e);
    return 0;
  }
}

export function getStagingDir(): string {
  return STAGING_DIR;
}
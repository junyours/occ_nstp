// src/hooks/useFreshness.ts
import { useOnline } from "./useOnline";
import { useSyncQueue } from "./useSyncQueue";

/**
 * Returns whether the UI is showing potentially stale data.
 *
 * Stale when:
 *   - offline (can't refresh), OR
 *   - offline queue has pending items (local state may be ahead of server)
 */
export function useFreshness() {
  const online = useOnline();
  const { count } = useSyncQueue();
  const isStale = !online || count > 0;
  return { isStale, online, pendingCount: count };
}
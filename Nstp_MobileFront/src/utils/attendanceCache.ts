import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuthSnapshot } from '../lib/offline/account';

async function key(sessionId: number | string, userId?: number | string) {
  const owner = userId == null ? (await getAuthSnapshot())?.userId : String(userId);
  return owner ? `attendance_checked_in_${owner}_${sessionId}` : null;
}

export const attendanceCache = {
  async markCheckedIn(sessionId: number | string, userId?: number | string): Promise<void> {
    const storageKey = await key(sessionId, userId);
    if (storageKey) await AsyncStorage.setItem(storageKey, '1');
  },
  async hasCheckedIn(sessionId: number | string, userId?: number | string): Promise<boolean> {
    try { const storageKey = await key(sessionId, userId); return storageKey ? (await AsyncStorage.getItem(storageKey)) === '1' : false; }
    catch { return false; }
  },
  async clear(sessionId: number | string, userId?: number | string): Promise<void> {
    const storageKey = await key(sessionId, userId);
    if (storageKey) await AsyncStorage.removeItem(storageKey);
  },
};

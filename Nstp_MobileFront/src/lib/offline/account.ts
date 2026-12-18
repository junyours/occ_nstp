import * as SecureStore from 'expo-secure-store';

export async function getAuthSnapshot(): Promise<{userId: string; token: string} | null> {
  try {
    const [raw, token] = await Promise.all([SecureStore.getItemAsync('user'), SecureStore.getItemAsync('token')]);
    const user = raw ? JSON.parse(raw) : null;
    return user?.id != null && token ? {userId: String(user.id), token} : null;
  } catch { return null; }
}

export async function isCurrentAccount(userId: string | number): Promise<boolean> {
  return (await getAuthSnapshot())?.userId === String(userId);
}

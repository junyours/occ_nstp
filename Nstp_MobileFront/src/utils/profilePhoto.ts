/** Prefer the API-served file; no public/storage link or remote initials image is required. */
export function profilePhotoUrl(user: { id?: number; profile_photo?: string | null; profile_photo_url?: string | null } | null | undefined,
  apiBase: string | undefined): string | null {
  if (!user) return null;
  const photo = user.profile_photo?.trim();
  const provided = user.profile_photo_url?.trim();
  const base = apiBase?.replace(/\/+$/, '');
  if (photo && !/^https?:\/\//i.test(photo) && base && user.id) {
    return `${base}/profile-photos/${user.id}?v=${encodeURIComponent(photo.split('/').pop() || '')}`;
  }
  const candidate = provided || photo;
  if (!candidate || /ui-avatars\.com/i.test(candidate)) return null;
  if (/^https?:\/\//i.test(candidate)) {
    // Correct legacy http links when the API is served over HTTPS on the same host.
    if (base?.startsWith('https://')) {
      try { const result = new URL(candidate); if (result.host === new URL(base).host) result.protocol = 'https:'; return result.toString(); }
      catch { return null; }
    }
    return candidate;
  }
  if (!base || !candidate.startsWith('/')) return null;
  try { return new URL(candidate, base).toString(); } catch { return null; }
}

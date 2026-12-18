/** API addresses are public build settings, not credentials. */
export function resolveApiEndpoint(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    if (!['https:', 'http:'].includes(url.protocol) || !url.hostname ||
        url.username || url.password || url.search || url.hash ||
        !/\/api\/?$/.test(url.pathname)) return undefined;
    return url.toString().replace(/\/+$/, '');
  } catch { return undefined; }
}

// Last answers from the server, kept while the app is open: a screen you have seen shows at once and refreshes behind.
const cache = new Map<string, unknown>();

export const cached = <T>(url: string | null) => (url ? (cache.get(url) as T | undefined) : undefined);
export function keep(url: string, value: unknown) {
  cache.delete(url);
  cache.set(url, value);
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
}
export const forget = () => cache.clear();

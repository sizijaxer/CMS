/** Reads a JSON value from session storage, or the fallback when it is missing or unreadable. */
export function loadSession<T>(key: string, fallback: T): T {
  try {
    const json = sessionStorage.getItem(key);
    return json === null ? fallback : (JSON.parse(json) as T);
  } catch {
    return fallback;
  }
}

export function saveSession(key: string, value: unknown): void {
  sessionStorage.setItem(key, JSON.stringify(value));
}

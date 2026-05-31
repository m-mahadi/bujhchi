const APP_PREFIXES = ["/teacher", "/student"] as const;

function normalizePathname(path: string): string | null {
  if (path.includes("..") || /%2e/i.test(path)) {
    return null;
  }

  try {
    const url = new URL(path, "http://local");
    if (url.origin !== "http://local" || url.username || url.password) {
      return null;
    }
    return url.pathname;
  } catch {
    return null;
  }
}

/** Allow only in-app paths under /teacher or /student (no open redirects). */
export function safeAppPath(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }

  const path = raw.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) {
    return null;
  }

  const normalized = normalizePathname(path);
  if (!normalized) {
    return null;
  }

  for (const prefix of APP_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
      return normalized;
    }
  }

  return null;
}

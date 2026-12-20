export const CLIPBOARD_LINK_TTL_MS = 2 * 60 * 1000;
const SAME_COPY_EVENT_GUARD_MS = 2000;

export interface ClipboardLinkRecord {
  url: string;
  observedAt: number;
  handled: boolean;
}

/**
 * A copied link is eligible for one automatic open during its observation window.
 * Explicit clipboard change events can start a new window for the same URL.
 */
export function evaluateClipboardLink(
  previous: ClipboardLinkRecord | null,
  url: string | null,
  now: number,
  clipboardChanged: boolean,
  busy: boolean,
  copiedAt = now,
): { record: ClipboardLinkRecord | null; shouldOpen: boolean } {
  if (!url) return { record: null, shouldOpen: false };

  const observedAt = copiedAt > 0 && copiedAt <= now ? copiedAt : now;

  const freshCopy =
    clipboardChanged &&
    previous?.url === url &&
    (copiedAt === now
      ? now - previous.observedAt > SAME_COPY_EVENT_GUARD_MS
      : observedAt > previous.observedAt);
  const record =
    !previous || previous.url !== url || freshCopy
      ? { url, observedAt, handled: false }
      : previous;

  if (record.handled) return { record, shouldOpen: false };

  if (now - record.observedAt > CLIPBOARD_LINK_TTL_MS) {
    return { record: { ...record, handled: true }, shouldOpen: false };
  }

  if (busy) return { record, shouldOpen: false };

  return { record: { ...record, handled: true }, shouldOpen: true };
}

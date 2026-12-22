// Keep only the newest request of each kind.
//
// Dragging a slider asks for the same analysis many times over. Each new ask cancels
// the one before it, and waits briefly before starting, so only the value the user
// settles on is computed.

export const SETTLE_MS = 400;

const inFlight = new Map<string, AbortController>();

/** Cancel the newest request with this tag, if one is running. */
export function cancelLatest(tag: string): void {
  inFlight.get(tag)?.abort();
  inFlight.delete(tag);
}

/** Run `start` after a short pause unless a newer call with the same `tag` arrives,
 *  which rejects this one with an AbortError. */
export async function latest<T>(
  tag: string, start: (signal: AbortSignal) => Promise<T>, settleMs = SETTLE_MS,
): Promise<T> {
  inFlight.get(tag)?.abort();
  const controller = new AbortController();
  inFlight.set(tag, controller);
  const { signal } = controller;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, settleMs);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("superseded by a newer request", "AbortError"));
      });
    });
    return await start(signal);
  } finally {
    if (inFlight.get(tag) === controller) inFlight.delete(tag);
  }
}

import type { TxVerification } from "./near";

const VERIFICATION_TTL_MS = 5 * 60 * 1000;
const MAX_VERIFICATIONS = 1000;

export function cacheTransactionVerification(
  verify: (hash: string) => Promise<TxVerification>,
): (hash: string) => Promise<TxVerification> {
  const confirmed = new Map<string, { result: TxVerification; expiresAt: number }>();
  const inFlight = new Map<string, Promise<TxVerification>>();

  return async (hash) => {
    const cached = confirmed.get(hash);
    if (cached) {
      confirmed.delete(hash);
      if (cached.expiresAt > Date.now()) {
        confirmed.set(hash, cached);
        return cached.result;
      }
    }

    const pending = inFlight.get(hash);
    if (pending) return pending;

    const lookup = verify(hash).then((result) => {
      if (result.found) {
        confirmed.set(hash, { result, expiresAt: Date.now() + VERIFICATION_TTL_MS });
        if (confirmed.size > MAX_VERIFICATIONS) {
          const oldest = confirmed.keys().next();
          if (!oldest.done) confirmed.delete(oldest.value);
        }
      }
      return result;
    }).finally(() => {
      inFlight.delete(hash);
    });
    inFlight.set(hash, lookup);
    return lookup;
  };
}

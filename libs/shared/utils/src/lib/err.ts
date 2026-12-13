/**
 * A tiny Result-like helper for backend error handling.
 *
 * `Err` is a zero-allocation wrapper around an Error instance that lets callers
 * decide what to do — return a JSON body, log, retry, etc. — instead of forcing
 * an exception-throwing path.
 */

export class Err extends Error {
  public readonly code: string;

  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
    Object.setPrototypeOf(this, Err.prototype);
  }
}

/** Type-level hint that `T` was wrapped in a successful result. */
export type Ok<T> = T & { __ok: true };

/** Assert that the value is not an Err — re-throws if it is. */
export function assertOk<T>(value: T | Err): asserts value is T {
  if (value instanceof Err) throw value;
}

/** Return `err` to the caller as a Hono JSON response when it is an error. */
export function guardErr<T>(
  result: T | Err,
  fallback?: () => ResponseInit,
): result extends Ok<T> ? null : (ResponseInit | undefined) {
  if (result instanceof Err) return { status: 500, ok: false };
  return null;
}

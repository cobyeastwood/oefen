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

/** Assert that the value is not an Err — re-throws if it is. */
export function assertOk<T>(value: T | Err): asserts value is T {
  if (value instanceof Err) throw value;
}

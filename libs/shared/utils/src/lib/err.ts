/**
 * A structured error carrying a machine-readable `code` so callers can branch on
 * the failure kind instead of parsing a human-readable message.
 *
 * The API's `onError` handler inspects `instanceof Err` to surface `code` in the
 * response body; any other error falls back to a generic internal-error message.
 */

export class Err extends Error {
  public readonly code: string;

  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
    // Restore the prototype chain after `extends Error` (required under CommonJS
    // targets where `instanceof` would otherwise break).
    Object.setPrototypeOf(this, Err.prototype);
  }
}

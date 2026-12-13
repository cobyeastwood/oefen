import { describe, expect, it } from 'vitest';

import { Err, assertOk } from './err';

describe('Err', () => {
  it('extends Error and has a code', () => {
    const err = new Err('VALIDATION_ERROR', 'bad input');
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('bad input');
    expect(err.code).toBe('VALIDATION_ERROR');
  });

  it('defaults message to code when omitted', () => {
    const err = new Err('VALIDATION_ERROR');
    expect(err.message).toBe('VALIDATION_ERROR');
    expect(err.code).toBe('VALIDATION_ERROR');
  });

  it('has correct prototype chain', () => {
    const err = new Err('TEST');
    expect(err instanceof Err).toBe(true);
    expect(err instanceof Error).toBe(true);
  });
});

describe('assertOk', () => {
  it('does nothing when passed a non-Err value', () => {
    expect(() => assertOk('hello')).not.toThrow();
    expect(() => assertOk(42)).not.toThrow();
    expect(() => assertOk(null)).not.toThrow();
    expect(() => assertOk(undefined)).not.toThrow();
  });

  it('throws the Err when passed an Err instance', () => {
    const err = new Err('VALIDATION_ERROR', 'bad');
    expect(() => assertOk(err)).toThrow(err);
  });

  it('narrows type to non-Err in callers scope (runtime check)', () => {
    const result: string | Err = 'ok';
    expect(() => assertOk(result)).not.toThrow();
  });

  it('throws when the union member is Err at runtime', () => {
    const result: string | Err = new Err('X');
    expect(() => assertOk(result)).toThrow(new Err('X'));
  });
});

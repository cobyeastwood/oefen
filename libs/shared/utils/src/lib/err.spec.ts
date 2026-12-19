import { describe, expect, it } from 'vitest';

import { Err } from './err';

describe('Err', () => {
  it('carries the code and message', () => {
    const err = new Err('VALIDATION_ERROR', 'bad input');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(Err);
    expect(err.message).toBe('bad input');
    expect(err.code).toBe('VALIDATION_ERROR');
  });

  it('defaults the message to the code when omitted', () => {
    const err = new Err('VALIDATION_ERROR');
    expect(err.message).toBe('VALIDATION_ERROR');
    expect(err.code).toBe('VALIDATION_ERROR');
  });

  it('preserves the Err prototype chain under instanceof', () => {
    const err = new Err('TEST');
    expect(err instanceof Err).toBe(true);
    expect(err instanceof Error).toBe(true);
  });
});

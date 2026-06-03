import { describe, it, expect } from 'vitest';

import { buildFallback } from '../src/agent/fallback';

describe('fallback', () => {

  it('returns deterministic response', () => {

    const result =
      buildFallback(
        [],
        Date.now(),
        3500,
      );

    expect(
      result.fallback_used,
    ).toBe(true);

    expect(
      result.steps.length,
    ).toBeGreaterThan(0);
  });

});
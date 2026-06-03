import { describe, it, expect } from 'vitest';

import {
  buildContext,
} from '../src/agent/context';

describe('context budget', () => {

  it('evicts low-value history when budget is small', () => {

    const context =
      buildContext({
        stepIndex: 0,
        tokenBudget: 250,
        userMessage:
          'Update month 4 with MLOps',
        sessionHistory: [
          {
            role: 'user',
            content:
              'Explain transfer learning tutorial',
          },
          {
            role: 'assistant',
            content:
              'Transfer learning explanation',
          },
          {
            role: 'user',
            content:
              'Please save roadmap update',
          },
        ],
        toolResults: [],
        useRetryPrompt: false,
      });

    expect(
      context.evicted.length,
    ).toBeGreaterThan(0);
  });

});
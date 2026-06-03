import {
  describe,
  it,
  expect,
  vi,
} from 'vitest';

vi.mock('../src/llm/client', () => ({
  callLLM: () =>
    new Promise(() => {}),
  LLM_META: {
    provider: 'test',
    model: 'test',
  },
}));

import { runAgentLoop } from '../src/agent/loop';

describe('timeout path', () => {

  it('returns structured timeout response', async () => {

    const result =
      await runAgentLoop({
        user_message: 'save roadmap',
        session_history: [],
        token_budget_per_model_call: 3500,
        max_steps: 1,
      });

    expect(
      result.fallback_used ||
      !result.success,
    ).toBeTruthy();
  });

});
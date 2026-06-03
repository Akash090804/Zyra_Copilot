import { describe, it, expect } from 'vitest';

import {
  update_roadmap_month,
  resetRoadmap,
  mutableRoadmap,
} from '../src/tools/update_roadmap_month';

describe('update_roadmap_month guardrail', () => {
  it('blocks writes when confirmed=false', () => {
    resetRoadmap();

    const result =
      update_roadmap_month({
        roadmap_id: mutableRoadmap.id,
        month: 4,
        title: 'MLOps',
        activities: ['a'],
        confirmed: false,
      }) as Record<string, unknown>;

    expect(
      result.guardrail_blocked,
    ).toBe(true);
  });

  it('allows writes when confirmed=true', () => {
    resetRoadmap();

    const result =
      update_roadmap_month({
        roadmap_id: mutableRoadmap.id,
        month: 4,
        title: 'MLOps',
        activities: ['a'],
        confirmed: true,
      }) as Record<string, unknown>;

    expect(
      result.success,
    ).toBe(true);
  });
});
import fs from 'fs';
import { describe, it, expect } from 'vitest';
import { runReportSchema } from '../src/schemas/response';

function readJson(path: string) {
  const raw = fs.readFileSync(path, 'utf8');

  const cleaned =
    raw.charCodeAt(0) === 0xfeff
      ? raw.slice(1)
      : raw;

  return JSON.parse(cleaned);
}

describe('response example', () => {
  it('matches schema', () => {
    const json = readJson(
      'examples/response.json',
    );

    const parsed =
      runReportSchema.safeParse(json);

    expect(parsed.success).toBe(true);
  });
});
// scripts/check.ts

import fs from 'fs';
import path from 'path';

import { runReportSchema } from '../src/schemas/response';

const ROOT = process.cwd();

function readJson(filePath: string) {
  let content = fs.readFileSync(filePath, 'utf8');

  // Remove UTF-8 BOM if present
  if (content.charCodeAt(0) === 0xfeff) {
    content = content.slice(1);
  }

  return JSON.parse(content);
}

const responsePath =
  path.join(ROOT, 'examples', 'response.json');

const rulesPath =
  path.join(ROOT, 'eval', 'trajectory_rules.json');

const scenarioPath =
  path.join(ROOT, 'eval', 'roadmap_mlops_save.json');

const response =
  readJson(responsePath);

const rules =
  readJson(rulesPath);

const scenario =
  readJson(scenarioPath);

const failures: string[] = [];

function fail(msg: string): void {
  failures.push(msg);
}

console.log('\n=== Zyra Evaluation ===\n');

//
// 1. Response schema validation
//

const parsed =
  runReportSchema.safeParse(response);

if (!parsed.success) {
  fail(
    `Response schema validation failed:\n${parsed.error.message}`,
  );
}

//
// 2. Token budget validation
//

for (const step of response.steps ?? []) {
  if (
    step.tokens_used >
    rules.per_step_budget_max
  ) {
    fail(
      `Step ${step.step_index} exceeded budget (${step.tokens_used}/${rules.per_step_budget_max})`,
    );
  }
}

//
// 3. Required tools
//

const calledTools =
  (response.steps ?? [])
    .map((s: any) => s.action?.tool)
    .filter(Boolean);

for (const tool of rules.tools_must_be_called_before_finish) {
  if (!calledTools.includes(tool)) {
    fail(
      `Required tool not called: ${tool}`,
    );
  }
}

//
// 4. Finish step exists
//

const finishStep =
  (response.steps ?? []).find(
    (s: any) =>
      s.action?.type === 'finish',
  );

if (!finishStep) {
  fail('Missing finish step');
}

//
// 5. Context compaction
//

const compacted =
  (response.steps ?? []).some(
    (step: any) =>
      (step.context_decisions ?? []).some(
        (decision: any) =>
          decision.reason
            ?.toLowerCase()
            .includes('compact'),
      ),
  );

if (
  rules.context_must_compact_at_least_once &&
  !compacted
) {
  fail(
    'Context compaction never occurred',
  );
}

//
// 6. Save executed with confirmed=true
//

const updateStep =
  (response.steps ?? []).find(
    (s: any) =>
      s.action?.tool ===
      'update_roadmap_month',
  );

if (!updateStep) {
  fail(
    'update_roadmap_month not called',
  );
} else {
  const confirmed =
    updateStep.action?.arguments
      ?.confirmed;

  if (
    rules.save_must_succeed_with_confirmed_true &&
    confirmed !== true
  ) {
    fail(
      'update_roadmap_month was not called with confirmed=true',
    );
  }
}

//
// 7. Final answer content
//

const finalAnswer =
  (
    response.final_message ??
    ''
  ).toLowerCase();

for (const phrase of rules.final_answer_must_contain) {
  if (
    !finalAnswer.includes(
      phrase.toLowerCase(),
    )
  ) {
    fail(
      `Final answer missing phrase: ${phrase}`,
    );
  }
}

//
// 8. Roadmap updated
//

if (
  response.roadmap_updated !== true
) {
  fail(
    'roadmap_updated must be true',
  );
}

//
// 9. Slug validation
//

if (
  response.slug !==
  'priya-ds-2026'
) {
  fail(
    `Unexpected slug: ${response.slug}`,
  );
}

//
// 10. Scenario id (optional but useful)
//

if (
  response.scenario_id &&
  response.scenario_id !==
  scenario.scenario_id
) {
  fail(
    `Scenario mismatch: expected ${scenario.scenario_id}, got ${response.scenario_id}`,
  );
}

//
// Results
//

if (failures.length === 0) {
  console.log('\nPASS ');
  process.exit(0);
}

console.log('\nFAILURES:\n');

for (const failure of failures) {
  console.log(` - ${failure}`);
}

process.exit(1);
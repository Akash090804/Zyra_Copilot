import { z } from 'zod';

const contextDecisionSchema = z.object({
  reason: z.string(),
  block: z.string().optional(),
});

const actionSchema = z.object({
  type: z.enum(['tool_call', 'finish', 'guardrail_block', 'error']),
  tool: z.string().optional(),
  arguments: z.record(z.string(), z.unknown()).optional(),
  result_summary: z.string().optional(),
});

export const stepSchema = z.object({
  step_index: z.number().int(),
  tokens_used: z.number().int(),
  token_budget: z.number().int(),
  context_included: z.array(z.string()),
  context_evicted: z.array(z.string()),
  context_decisions: z.array(contextDecisionSchema).optional(),
  action: actionSchema,
});

export const runReportSchema = z.object({
  // core assignment fields
  success: z.boolean(),
  final_message: z.string(),
  roadmap_updated: z.boolean(),
  slug: z.string(),
  steps: z.array(stepSchema).min(1),
  context_trace: z.array(stepSchema),
  provider: z.string(),
  model: z.string(),
  // run_report.schema.json compatibility
  scenario_id: z.string().optional(),
  mode: z.enum(['live']).optional(),
  // optional metadata
  latency_ms: z.number().int().optional(),
  fallback_used: z.boolean().optional(),
  retry_count: z.number().int().optional(),
});

export type RunReport = z.infer<typeof runReportSchema>;
export type AgentStep = z.infer<typeof stepSchema>;
export type ContextDecision = z.infer<typeof contextDecisionSchema>;
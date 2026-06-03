import { copilotRequest } from '../schemas/request';
import { RunReport, AgentStep } from '../schemas/response';
import { callLLM, LLM_META, ToolCall } from '../llm/client';
import {
  buildContext,
  buildStepRecord,
  buildRoadmapSummary,
  ToolResultEntry,
} from './context';
import { dispatchTool } from '../tools/registry';
import {
  mutableRoadmap,
  resetRoadmap,
} from '../tools/update_roadmap_month';
import { buildFallback } from './fallback';

const OVERALL_TIMEOUT_MS = 60_000;

// update_roadmap_month is NOT forced — it requires user-supplied args
// (month, title, activities) that only the LLM can infer from the request.
// The LLM will call it correctly once it sees get_user_profile + get_roadmap
// + search_kb results in context.
const REQUIRED_SEQUENCE = [
  'get_user_profile',
  'get_roadmap',
  'search_kb',
] as const;

export async function runAgentLoop(
  request: copilotRequest,
): Promise<RunReport> {
  resetRoadmap();

  const startMs = Date.now();

  const {
    user_message,
    session_history,
    token_budget_per_model_call,
    max_steps,
  } = request;

  const steps: AgentStep[] = [];
  const toolResults: ToolResultEntry[] = [];

  let roadmapUpdated = false;
  let slug = mutableRoadmap.slug;
  let finalMessage = 'Task complete.';
  let retryCount = 0;
  let fallbackUsed = false;
  let invalidCount = 0;

  const calledTools = new Set<string>();

  const overallTimeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('OVERALL_TIMEOUT')), OVERALL_TIMEOUT_MS),
  );

  try {
    const result = await Promise.race([executeLoop(), overallTimeout]);
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isTimeout = msg === 'OVERALL_TIMEOUT' || msg === 'LLM_TIMEOUT';

    return {
      success: false,
      final_message: isTimeout
        ? 'Request timed out. Please try again.'
        : `Agent error: ${msg}`,
      roadmap_updated: roadmapUpdated,
      slug,
      steps: steps.length > 0
        ? steps
        : [{
            step_index: 0,
            tokens_used: 0,
            token_budget: token_budget_per_model_call,
            context_included: [],
            context_evicted: [],
            context_decisions: [{ reason: `Fatal error: ${msg}` }],
            action: { type: 'error', result_summary: msg },
          }],
      context_trace: steps,
      provider: LLM_META.provider,
      model: LLM_META.model,
      latency_ms: Date.now() - startMs,
      fallback_used: fallbackUsed,
      retry_count: retryCount,
      mode: 'live',
    };
  }

  async function executeLoop(): Promise<RunReport> {
    for (let stepIndex = 0; stepIndex < max_steps; stepIndex++) {

      // ── Force the next required step if LLM is about to be called ─────────
      // Before asking the LLM, check if there is a required step not yet done.
      // If so, run it in code and inject the result — never ask the LLM to
      // self-correct, it will just repeat the same wrong tool call.
      const nextRequired = getNextRequired();
      if (nextRequired) {
        await forceStep(nextRequired, stepIndex);
        // After forcing, check again — if all required steps are done we can
        // let the LLM call finish, otherwise loop around to force the next one.
        continue;
      }

      // ── All required steps done — now ask LLM (it should call finish) ─────
      const context = buildContext({
        stepIndex,
        tokenBudget: token_budget_per_model_call,
        userMessage: user_message,
        sessionHistory: session_history,
        toolResults,
        useRetryPrompt: invalidCount > 0,
      });

      let llmResponse;

      try {
        llmResponse = await callLLM(context.messages);
        console.log('\n===== LLM RESPONSE =====\n', JSON.stringify(llmResponse, null, 2), '\n========================\n');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);

        steps.push(buildStepRecord({
          stepIndex,
          tokenBudget: token_budget_per_model_call,
          context,
          action: { type: 'error', result_summary: `LLM call failed: ${msg}` },
        }));

        fallbackUsed = true;
        return buildFallback(steps, startMs, token_budget_per_model_call);
      }

      // ── Invalid output: no tool_calls and no text ─────────────────────────
      if (!llmResponse.tool_calls && !llmResponse.text) {
        invalidCount++;
        retryCount++;

        steps.push(buildStepRecord({
          stepIndex,
          tokenBudget: token_budget_per_model_call,
          context,
          action: { type: 'error', result_summary: `Invalid LLM output (attempt ${invalidCount})` },
        }));

        if (invalidCount >= 2) {
          fallbackUsed = true;
          return buildFallback(steps, startMs, token_budget_per_model_call);
        }

        continue;
      }

      invalidCount = 0;

      // ── Text-only response: treat as finish ───────────────────────────────
      if (!llmResponse.tool_calls && llmResponse.text) {
        finalMessage = llmResponse.text;

        steps.push(buildStepRecord({
          stepIndex,
          tokenBudget: token_budget_per_model_call,
          context,
          action: { type: 'finish', result_summary: finalMessage.slice(0, 200) },
        }));

        break;
      }

      // ── Tool call path ────────────────────────────────────────────────────
      const toolCall = llmResponse.tool_calls![0] as ToolCall;
      const toolName = toolCall.function.name;
      let parsedArgs: Record<string, unknown> = {};

      try {
        console.log('\n===== RAW TOOL ARGS =====\n', toolCall.function.arguments, '\n=========================\n');
        parsedArgs = JSON.parse(toolCall.function.arguments) as Record<string, unknown>;
      } catch {
        console.error('Failed to parse tool args:', toolCall.function.arguments);
        invalidCount++;
        retryCount++;

        steps.push(buildStepRecord({
          stepIndex,
          tokenBudget: token_budget_per_model_call,
          context,
          action: { type: 'error', result_summary: `Malformed JSON args for ${toolName}` },
        }));

        if (invalidCount >= 2) {
          fallbackUsed = true;
          return buildFallback(steps, startMs, token_budget_per_model_call);
        }

        continue;
      }

      // ── At this point all required steps are done ─────────────────────────
      // The only valid tool calls are finish (expected) or a repeat (ignore).

      // ── Dedup: skip tools already successfully called ─────────────────────
      const dedupExempt = new Set(['finish']);
      if (!dedupExempt.has(toolName) && calledTools.has(toolName)) {
        console.log(`Skipping duplicate tool call: ${toolName}`);
        const existing = toolResults.find(r => r.toolName === toolName);
        if (existing) {
          toolResults.push({
            stepIndex,
            toolName,
            toolCallId: toolCall.id,
            toolArgs: toolCall.function.arguments,
            fullContent: existing.fullContent,
            summary: existing.summary,
            compacted: false,
          });
          steps.push(buildStepRecord({
            stepIndex,
            tokenBudget: token_budget_per_model_call,
            context,
            action: {
              type: 'tool_call',
              tool: toolName,
              arguments: parsedArgs,
              result_summary: `(cached) ${existing.summary.slice(0, 200)}`,
            },
          }));
        }
        continue;
      }

      // ── Type coercion for update_roadmap_month ────────────────────────────
      if (toolName === 'update_roadmap_month') {
        if (typeof parsedArgs.month === 'string') {
          parsedArgs.month = parseInt(parsedArgs.month as string, 10);
        }
        if (typeof parsedArgs.confirmed === 'string') {
          parsedArgs.confirmed = (parsedArgs.confirmed as string) === 'true';
        }
        if (typeof parsedArgs.activities === 'string') {
          try {
            parsedArgs.activities = JSON.parse(parsedArgs.activities as string) as string[];
          } catch {
            parsedArgs.activities = [parsedArgs.activities as string];
          }
        }
      }

      const result = dispatchTool(toolName, parsedArgs);

      // ── Guardrail block from tool itself ──────────────────────────────────
      const isGuardrailBlock =
        typeof result === 'object' &&
        result !== null &&
        'guardrail_blocked' in result &&
        (result as { guardrail_blocked: boolean }).guardrail_blocked === true;

      if (isGuardrailBlock) {
        const errorMsg = (result as unknown as { error: string }).error;

        steps.push(buildStepRecord({
          stepIndex,
          tokenBudget: token_budget_per_model_call,
          context,
          action: {
            type: 'guardrail_block',
            tool: toolName,
            arguments: parsedArgs,
            result_summary: errorMsg,
          },
        }));

        toolResults.push({
          stepIndex,
          toolName,
          toolCallId: toolCall.id,
          toolArgs: toolCall.function.arguments,
          fullContent: JSON.stringify({ error: errorMsg }),
          summary: `GUARDRAIL: ${errorMsg}`,
          compacted: false,
        });

        continue;
      }

      // ── Finish tool ───────────────────────────────────────────────────────
      if (toolName === 'finish') {
        finalMessage = (result as { message: string }).message;

        steps.push(buildStepRecord({
          stepIndex,
          tokenBudget: token_budget_per_model_call,
          context,
          action: {
            type: 'finish',
            tool: 'finish',
            arguments: parsedArgs,
            result_summary: finalMessage.slice(0, 200),
          },
        }));

        break;
      }

      // ── Normal tool result ────────────────────────────────────────────────
      const resultJson = JSON.stringify(result);

      if (
        toolName === 'update_roadmap_month' &&
        typeof result === 'object' &&
        result !== null &&
        'success' in result &&
        (result as { success: boolean }).success
      ) {
        roadmapUpdated = true;
        slug = mutableRoadmap.slug;
      }

      const summary = toolName === 'get_roadmap'
        ? buildRoadmapSummary(resultJson)
        : `${toolName}: ${resultJson.slice(0, 150)}`;

      calledTools.add(toolName);

      toolResults.push({
        stepIndex,
        toolName,
        toolCallId: toolCall.id,
        toolArgs: toolCall.function.arguments,
        fullContent: resultJson,
        summary,
        compacted: false,
      });

      steps.push(buildStepRecord({
        stepIndex,
        tokenBudget: token_budget_per_model_call,
        context,
        action: {
          type: 'tool_call',
          tool: toolName,
          arguments: parsedArgs,
          result_summary: summary.slice(0, 200),
        },
      }));
    }

    return {
      success: roadmapUpdated,
      final_message: finalMessage,
      roadmap_updated: roadmapUpdated,
      slug,
      steps,
      context_trace: steps,
      provider: LLM_META.provider,
      model: LLM_META.model,
      latency_ms: Date.now() - startMs,
      fallback_used: fallbackUsed,
      retry_count: retryCount,
      mode: 'live',
    };
  }

  // ── Returns the next tool in REQUIRED_SEQUENCE not yet in calledTools ─────
  function getNextRequired(): string | null {
    for (const t of REQUIRED_SEQUENCE) {
      if (!calledTools.has(t)) return t;
    }
    return null;
  }

  // ── Runs a required tool in code and injects result into toolResults ───────
  async function forceStep(toolName: string, stepIndex: number): Promise<void> {
    const forcedCallId = `forced_${stepIndex}_${toolName}`;

    // Build args from already-collected state
    let args: Record<string, unknown> = {};

    if (toolName === 'get_roadmap') {
      // roadmap_id comes from get_user_profile result — key is active_roadmap_id
      const profileEntry = toolResults.find(r => r.toolName === 'get_user_profile');
      if (profileEntry) {
        try {
          const profileData = JSON.parse(profileEntry.fullContent) as { active_roadmap_id?: string };
          if (profileData.active_roadmap_id) {
            args = { roadmap_id: profileData.active_roadmap_id };
          }
        } catch { /* leave args empty, tool will return its own error */ }
      }
    }

    if (toolName === 'search_kb') {
      // Use the user_message as query — always present
      args = { query: request.user_message };
    }

    const result = dispatchTool(toolName, args);
    const resultJson = JSON.stringify(result);
    const summary = toolName === 'get_roadmap'
      ? buildRoadmapSummary(resultJson)
      : `${toolName}: ${resultJson.slice(0, 150)}`;

    const isError =
      typeof result === 'object' &&
      result !== null &&
      'error' in result;

    // Only mark as called if the tool succeeded — if it errored, the LLM
    // must still be able to call it (dedup must not block it).
    if (!isError) {
      calledTools.add(toolName);
    }

    // Build a minimal context just for the step record
    const context = buildContext({
      stepIndex,
      tokenBudget: token_budget_per_model_call,
      userMessage: request.user_message,
      sessionHistory: session_history,
      toolResults,
      useRetryPrompt: false,
    });

    toolResults.push({
      stepIndex,
      toolName,
      toolCallId: forcedCallId,
      toolArgs: JSON.stringify(args),
      fullContent: resultJson,
      summary,
      compacted: false,
    });

    steps.push(buildStepRecord({
      stepIndex,
      tokenBudget: token_budget_per_model_call,
      context,
      action: {
        type: 'tool_call',
        tool: toolName,
        arguments: args,
        result_summary: `[auto] ${summary.slice(0, 200)}`,
      },
    }));
  }
}
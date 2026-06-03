import { SessionMessage } from '../schemas/request';
import { AgentStep } from '../schemas/response';
import { LLMMessage, ToolCall } from '../llm/client';
import { SYSTEM_PROMPT } from '../prompts/system';
import { RETRY_SYSTEM_PROMPT } from '../prompts/retry';

// ── Token estimation ──────────────────────────────────────────────────────────
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4) + 4;
}

// ── Tool result tracked across steps ─────────────────────────────────────────
export interface ToolResultEntry {
  stepIndex: number;
  toolName: string;
  toolCallId: string;
  toolArgs: string;
  fullContent: string;
  summary: string;
  compacted: boolean;
}

// ── Output of buildContext ────────────────────────────────────────────────────
export interface BuiltContext {
  messages: LLMMessage[];
  tokensUsed: number;
  included: string[];
  evicted: string[];
  decisions: Array<{ reason: string; block?: string }>;
}

export { SYSTEM_PROMPT, RETRY_SYSTEM_PROMPT };

// ── Roadmap compaction ────────────────────────────────────────────────────────
export function buildRoadmapSummary(fullJson: string): string {
  try {
    const r = JSON.parse(fullJson) as {
      id: string; slug: string; title: string;
      months: Array<{ month: number; title: string }>;
    };
    const months = r.months.map(m => `month ${m.month}: ${m.title}`).join(', ');
    return `[Roadmap loaded] id=${r.id} slug=${r.slug} — ${months}`;
  } catch {
    return '[Roadmap loaded — summary unavailable]';
  }
}

// ── Session turn scoring ──────────────────────────────────────────────────────
const LOW_VALUE = [/transfer learning/i, /fine.?tun/i, /imagenet/i, /semi.supervised/i, /domain adaptation/i, /housing/i, /lottery/i];
const HIGH_VALUE = [/mlops/i, /month\s*\d/i, /roadmap/i, /save/i, /data science/i, /update/i];

function scoreSessionTurn(msg: SessionMessage, idx: number, total: number): number {
  let score = 5;
  if (idx >= total - 2) score += 2;
  if (LOW_VALUE.some(p => p.test(msg.content))) score -= 4;
  if (HIGH_VALUE.some(p => p.test(msg.content))) score += 2;
  return Math.max(0, Math.min(10, score));
}

// ── Main context builder ──────────────────────────────────────────────────────
// Message order required by Groq/OpenAI:
//   system → session_history → [assistant(tool_calls) → tool]* → user
export function buildContext(params: {
  stepIndex: number;
  tokenBudget: number;
  userMessage: string;
  sessionHistory: SessionMessage[];
  toolResults: ToolResultEntry[];
  useRetryPrompt: boolean;
}): BuiltContext {
  const { stepIndex, tokenBudget, userMessage, sessionHistory, toolResults, useRetryPrompt } = params;

  const messages: LLMMessage[] = [];
  const included: string[] = [];
  const evicted: string[] = [];
  const decisions: Array<{ reason: string; block?: string }> = [];
  let tokensUsed = 0;

  // ── 1. System prompt — always first, never evicted ────────────────────────
  const systemPrompt = useRetryPrompt ? RETRY_SYSTEM_PROMPT : SYSTEM_PROMPT;
  const systemTokens = estimateTokens(systemPrompt);
  messages.push({ role: 'system', content: systemPrompt });
  tokensUsed += systemTokens;
  included.push('system_prompt');

  // ── 2. Session history — scored, evict low-value turns ───────────────────
  // Strip any assistant turns that have no text content (tool_call stubs from
  // prior runs). These poison the LLM into repeating the same wrong tool call
  // sequence instead of starting fresh with get_user_profile.
  const cleanSessionHistory = sessionHistory.filter(msg => {
    if (msg.role === 'assistant' && (!msg.content || msg.content.trim() === '')) return false;
    return true;
  });

  const userTokens = estimateTokens(userMessage);
  const sessionBudget = tokenBudget - systemTokens - userTokens - 200;

  if (sessionBudget <= 0) {
    cleanSessionHistory.forEach((m, i) => evicted.push(`session[${i}]:${m.role}`));
    if (cleanSessionHistory.length > 0) {
      decisions.push({
        reason: 'All session history evicted: budget exhausted by system + user message',
        block: 'session_all',
      });
    }
  } else {
    const scored = cleanSessionHistory.map((msg, idx) => ({
      msg, idx,
      tokens: msg.estimated_tokens ?? estimateTokens(msg.content),
      score: scoreSessionTurn(msg, idx, cleanSessionHistory.length),
    }));

    let budgetLeft = sessionBudget;
    const toInclude: typeof scored = [];
    const toEvict: typeof scored = [];

    for (const item of [...scored].sort((a, b) => b.score - a.score)) {
      if (item.tokens <= budgetLeft) {
        toInclude.push(item);
        budgetLeft -= item.tokens;
      } else {
        toEvict.push(item);
      }
    }

    // Restore chronological order before pushing
    toInclude.sort((a, b) => a.idx - b.idx);

    for (const item of toInclude) {
      messages.push({ role: item.msg.role as 'user' | 'assistant', content: item.msg.content });
      tokensUsed += item.tokens;
      included.push(`session[${item.idx}]:${item.msg.role}`);
    }

    for (const item of toEvict) {
      evicted.push(`session[${item.idx}]:${item.msg.role}`);
      decisions.push({
        reason: `Evicted session[${item.idx}] (${item.msg.role}, ~${item.tokens}t, score=${item.score}): low relevance to current task`,
        block: `session_turn_${item.idx}`,
      });
    }
  }

  // ── 3. In-run tool results — assistant stub + tool result pairs ───────────
  // Groq requires every tool message to be preceded by an assistant message
  // that contains the matching tool_calls entry. Orphaned tool messages = 400 error.
  for (const entry of toolResults) {
    // Compaction: swap full get_roadmap JSON for short summary after step 1
    if (entry.toolName === 'get_roadmap' && stepIndex > 1 && !entry.compacted) {
      entry.compacted = true;
      decisions.push({
        reason: `Compacted get_roadmap result at step ${stepIndex}: ~${estimateTokens(entry.fullContent)}t → ~${estimateTokens(entry.summary)}t`,
        block: 'get_roadmap_full_json',
      });
    }

    const content = entry.compacted ? entry.summary : entry.fullContent;
    const label = entry.compacted
      ? `tool_result:${entry.toolName}:compacted`
      : `tool_result:${entry.toolName}`;

    // Assistant stub — must come before the tool message
    messages.push({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: entry.toolCallId,
          type: 'function',
          function: {
            name: entry.toolName,
            arguments: entry.toolArgs,
          },
        } as ToolCall,
      ],
    });

    // Tool result
    messages.push({
      role: 'tool',
      content,
      tool_call_id: entry.toolCallId,
      name: entry.toolName,
    });

    tokensUsed += estimateTokens(content);
    included.push(label);
  }

  // ── 4. User message — always last ─────────────────────────────────────────
  messages.push({ role: 'user', content: userMessage });
  tokensUsed += userTokens;
  included.push('user_message');

  return { messages, tokensUsed, included, evicted, decisions };
}

// ── Build AgentStep record ────────────────────────────────────────────────────
export function buildStepRecord(params: {
  stepIndex: number;
  tokenBudget: number;
  context: BuiltContext;
  action: AgentStep['action'];
}): AgentStep {
  return {
    step_index: params.stepIndex,
    tokens_used: params.context.tokensUsed,
    token_budget: params.tokenBudget,
    context_included: params.context.included,
    context_evicted: params.context.evicted,
    context_decisions: params.context.decisions,
    action: params.action,
  };
}
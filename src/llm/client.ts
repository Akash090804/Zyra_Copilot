import catalog from '../../data/catalog.json';
import { GroqProvider } from './providers/groq';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: ToolCall[];
}

export interface LLMResponse {
  tool_calls: ToolCall[] | null;
  text: string | null;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface LLMProvider {
  call(messages: LLMMessage[]): Promise<LLMResponse>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tool definitions
// ─────────────────────────────────────────────────────────────────────────────

export const TOOL_DEFINITIONS = catalog.tools.map(tool => ({
  type: 'function' as const,
  function: {
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  },
}));

// ─────────────────────────────────────────────────────────────────────────────
// Provider metadata
// ─────────────────────────────────────────────────────────────────────────────

export const LLM_META = {
  provider: process.env.LLM_PROVIDER ?? 'groq',
  model: process.env.LLM_MODEL ?? 'llama-3.3-70b-versatile',
};

// ─────────────────────────────────────────────────────────────────────────────
// Provider factory
// ─────────────────────────────────────────────────────────────────────────────

function getProvider(): LLMProvider {
  switch ((process.env.LLM_PROVIDER ?? 'groq').toLowerCase()) {
    case 'groq':
      return new GroqProvider();
    default:
      throw new Error(`Unsupported LLM provider: ${process.env.LLM_PROVIDER}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Main call
// ─────────────────────────────────────────────────────────────────────────────

const LLM_TIMEOUT_MS = 30_000;

export async function callLLM(messages: LLMMessage[]): Promise<LLMResponse> {
  const provider = getProvider();

  const callPromise = provider.call(messages);

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('LLM_TIMEOUT')), LLM_TIMEOUT_MS),
  );

  return Promise.race([callPromise, timeoutPromise]);
}
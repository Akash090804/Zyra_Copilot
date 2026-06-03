import Groq from 'groq-sdk';

import {
  LLMProvider,
  LLMMessage,
  LLMResponse,
  ToolCall,
  TOOL_DEFINITIONS,
  LLM_META,
} from '../client';

export class GroqProvider implements LLMProvider {

  private client: Groq;

  constructor() {
    this.client = new Groq({
      apiKey: process.env.LLM_API_KEY,
    });
  }

  async call(
    messages: LLMMessage[],
  ): Promise<LLMResponse> {

    console.log(
      JSON.stringify(
        {
          model: LLM_META.model,
          tools: TOOL_DEFINITIONS,
          messages,
        },
        null,
        2,
      ),
    );
    const completion =
      await this.client.chat.completions.create({
        model: LLM_META.model,
        messages:
          messages as Groq.Chat.ChatCompletionMessageParam[],
        tools: TOOL_DEFINITIONS,
        tool_choice: 'required',
        max_tokens: 1024,
        temperature: 0,
      });
    console.log(
      '\n===== RAW GROQ RESPONSE =====\n',
      JSON.stringify(completion, null, 2),
      '\n=============================\n',
    );
    const choice = completion.choices[0];

    if (!choice) {
      throw new Error(
        'LLM returned no choices',
      );
    }

    console.log(
      "\n===== RAW CHOICE =====\n",
      JSON.stringify(choice, null, 2),
      "\n======================\n",
    );

    const msg = choice.message;
    console.log(
      "\n===== MESSAGE =====\n",
      JSON.stringify(msg, null, 2),
      "\n===================\n",
    );
    return {
      tool_calls: msg.tool_calls?.length
        ? (msg.tool_calls as ToolCall[])
        : null,

      text: msg.content ?? null,

      usage: {
        prompt_tokens:
          completion.usage?.prompt_tokens ?? 0,

        completion_tokens:
          completion.usage?.completion_tokens ?? 0,

        total_tokens:
          completion.usage?.total_tokens ?? 0,
      },
    };
  }
}
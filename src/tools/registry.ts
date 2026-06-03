import catalog from '../../data/catalog.json';

import { get_user_profile } from './get_user_profile';
import { get_roadmap } from './get_roadmap';
import { search_kb } from './search_kb';
import { update_roadmap_month } from './update_roadmap_month';
import { finish } from './finish';

type ToolHandler = (
  args: Record<string, unknown>,
) => unknown;

const REGISTRY: Record<string, ToolHandler> = {
  get_user_profile,
  get_roadmap,
  search_kb,
  update_roadmap_month,
  finish,
};

export function dispatchTool(
  name: string,
  args: Record<string, unknown>,
): unknown {
  const handler = REGISTRY[name];

  if (!handler) {
    return {
      error: `Unknown tool: ${name}`,
      available_tools: catalog.tools.map(
        tool => tool.name,
      ),
    };
  }

  try {
    return handler(args);
  } catch (err) {
    return {
      error: `Tool execution failed: ${name}`,
      details:
        err instanceof Error
          ? err.message
          : String(err),
    };
  }
}
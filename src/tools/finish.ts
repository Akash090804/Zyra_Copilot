export function finish(args: Record<string, unknown>): unknown {
  return {
    message:
      typeof args.message === 'string' &&
      args.message.trim()
        ? args.message.trim()
        : 'Task complete.',
  };
}
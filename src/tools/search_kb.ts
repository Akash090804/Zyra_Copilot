import kb from '../../data/kb.json';

export function search_kb(args: Record<string, unknown>): unknown {
  const query = (args.query as string) ?? '';
  if (!query) return { error: 'query is required' };

  const q = query.toLowerCase();
  const results = kb.chunks
    .map(chunk => ({
      id: chunk.id,
      text: chunk.text,
      score: chunk.keywords.reduce((acc, kw) => acc + (q.includes(kw.toLowerCase()) ? 2 : 0), 0),
    }))
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ id, text }) => ({ id, text }));

  return { results };
}
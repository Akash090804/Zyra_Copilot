import { mutableRoadmap } from './update_roadmap_month';

export function get_roadmap(args: Record<string, unknown>): unknown {
  if (!args.roadmap_id) {
    return { error: 'roadmap_id is required' };
  }

  if (args.roadmap_id !== mutableRoadmap.id) {
    return {
      error: `Roadmap not found: ${args.roadmap_id}`,
    };
  }

  return mutableRoadmap;
}
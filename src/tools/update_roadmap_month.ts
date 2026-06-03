import { z } from 'zod';
import roadmapData from '../../data/roadmap.json';

export const mutableRoadmap: typeof roadmapData =
  JSON.parse(JSON.stringify(roadmapData));

export function resetRoadmap(): void {
  const fresh = JSON.parse(
    JSON.stringify(roadmapData),
  ) as typeof roadmapData;

  Object.assign(mutableRoadmap, fresh);
}

const argsSchema = z.object({
  roadmap_id: z.string(),
  month: z.number().int().min(1).max(12),
  title: z.string().min(1),
  activities: z.array(z.string()).min(1),
  confirmed: z.boolean(),
});

export function update_roadmap_month(
  args: Record<string, unknown>,
): unknown {
  const parsed = argsSchema.safeParse(args);

  if (!parsed.success) {
    return {
      error: 'INVALID_ARGUMENTS',
      details: parsed.error.issues.map(
        issue =>
          `${issue.path.join('.')}: ${issue.message}`,
      ),
    };
  }

  const {
    roadmap_id,
    month,
    title,
    activities,
    confirmed,
  } = parsed.data;

  // ── Guardrail: writes require confirmation ──────────────────────
  if (!confirmed) {
    return {
      guardrail_blocked: true,
      error:
        'GUARDRAIL: update_roadmap_month requires confirmed=true. The user explicitly asked to save — call again with confirmed=true.',
    };
  }

  // ── Roadmap validation ──────────────────────────────────────────
  if (roadmap_id !== mutableRoadmap.id) {
    return {
      error: `Roadmap not found: ${roadmap_id}`,
    };
  }

  // ── Update existing month or create new month ──────────────────
  const existing = mutableRoadmap.months.find(
    m => m.month === month,
  );

  if (existing) {
    existing.title = title;
    existing.activities = activities;
  } else {
    mutableRoadmap.months.push({
      month,
      title,
      activities,
    });

    mutableRoadmap.months.sort(
      (a, b) => a.month - b.month,
    );
  }

  // ── Audit trail ────────────────────────────────────────────────
  mutableRoadmap.revision_history.push({
    at: new Date()
      .toISOString()
      .split('T')[0],
    note: `Updated month ${month}: ${title}`,
  });

  return {
    success: true,
    updated_month: month,
    slug: mutableRoadmap.slug,
  };
}
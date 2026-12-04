// Pure. Decides what the brief says; knows nothing about HTML or the database.
// daysUntil and nextMilestone live in data.js — they are pure, and data.js imports
// nothing, so borrowing them here costs nothing and avoids two date implementations
// that could disagree.
import { daysUntil, nextMilestone } from './data.js';

/**
 * Blocking work outranks everything. A task that is holding up other work costs
 * more than one that is merely late, so it appears once — at the top — and is
 * deliberately excluded from the lists below rather than shown twice.
 */
export function buildBrief({ tasks, milestones, activity, today }) {
  const live = tasks.filter((t) => t.status !== 'done');

  const blocking = live
    .filter((t) => (t.blocking_count ?? 0) > 0)
    .sort((a, b) => (b.blocking_count ?? 0) - (a.blocking_count ?? 0));
  const blockingIds = new Set(blocking.map((t) => t.id));

  const rest = live.filter((t) => !blockingIds.has(t.id));
  const overdue = rest.filter((t) => t.due_date && t.due_date < today);
  const dueToday = rest.filter((t) => t.due_date === today);

  const counts = {
    done: tasks.filter((t) => t.status === 'done').length,
    doing: tasks.filter((t) => t.status === 'doing').length,
    // Counted across everything, including blocking work, so the tile is honest.
    overdue: live.filter((t) => t.due_date && t.due_date < today).length,
  };

  const next = nextMilestone(milestones, today);
  const countdown = next
    ? { name: next.name, days: daysUntil(next.due_date, today), date: next.due_date }
    : null;

  return { blocking, overdue, dueToday, counts, countdown, movement: movementSummary(activity) };
}

/** What actually moved, from the activity log. */
export function movementSummary(activity) {
  const completed = activity.filter((a) => a.action === 'status' && /→ done/.test(a.detail ?? '')).length;
  const started = activity.filter((a) => a.action === 'status' && /→ doing/.test(a.detail ?? '')).length;
  const created = activity.filter((a) => a.action === 'created').length;
  return { completed, started, created, total: activity.length };
}

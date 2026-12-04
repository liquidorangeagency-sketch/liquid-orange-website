// Pure. Buckets things by date and lays out grids. No DOM, no database.
// Dates are handled as UTC throughout: a local-time Date would shift a date-only
// string by a day for anyone west of Greenwich, putting work on the wrong square.

/** Under Business an item belongs to its client; elsewhere, to its life area. */
function ownerOf(project) {
  return project?.workspace_name ?? project?.life_area_key ?? null;
}

/**
 * One map of ISO date -> items. Tasks without a due date are dropped: an
 * undated task is not urgent, and inventing a date for it would be a lie.
 */
export function calendarItems({ tasks = [], milestones = [], projects = [], owner = null }) {
  const byProject = new Map(projects.map((p) => [p.id, p]));
  const out = {};

  const push = (iso, item) => {
    if (!iso) return;
    if (owner && item.owner !== owner) return;
    (out[iso] ??= []).push(item);
  };

  for (const t of tasks) {
    const p = byProject.get(t.project_id);
    push(t.due_date, {
      kind: t.status === 'done' ? 'done' : 'task',
      id: t.id, title: t.title, colour: p?.colour ?? null,
      owner: ownerOf(p), project: p?.name ?? null,
    });
  }

  for (const m of milestones) {
    const p = byProject.get(m.project_id);
    push(m.due_date, {
      kind: 'milestone',
      id: m.id, title: m.name, colour: p?.colour ?? null,
      owner: ownerOf(p), project: p?.name ?? null,
    });
  }

  return out;
}

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** Days since Monday: JS gives 0 for Sunday, which would start the week wrong. */
function mondayOffset(date) {
  return (date.getUTCDay() + 6) % 7;
}

/** Whole weeks covering `month` (1-based), Monday first. */
export function monthCells(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const start = new Date(first);
  start.setUTCDate(start.getUTCDate() - mondayOffset(first));

  const last = new Date(Date.UTC(year, month, 0));
  const end = new Date(last);
  end.setUTCDate(end.getUTCDate() + (6 - mondayOffset(last)));

  const cells = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    cells.push({
      iso: iso(d),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === month - 1,
    });
  }
  return cells;
}

/** The seven days of the week containing `isoDate`, Monday first. */
export function weekDays(isoDate) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - mondayOffset(d));
  const days = [];
  for (let i = 0; i < 7; i++) {
    days.push({ iso: iso(d), day: d.getUTCDate(), month: d.getUTCMonth() + 1 });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return days;
}

// Pure functions: data in, HTML string out. No side effects, no DOM, no network.
// Every class is prefixed `pl-` and multi-word, so a modifier can never collide
// with an unrelated component (the mockup's .pill.proj vs .proj bug).
import { PALETTE, ink, fillAndText } from './colours.js';

export function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-07-24' -> '24 Jul'. Parsed by hand so no timezone can shift the day. */
export function formatDate(iso) {
  if (!iso) return '';
  const [, m, d] = String(iso).split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
}

export function formatRange(start, due) {
  if (start && due) return `${formatDate(start)} → ${formatDate(due)}`;
  return formatDate(due || start);
}

export function isOverdue(task, today) {
  if (task.status === 'done' || !task.due_date) return false;
  return task.due_date < today;
}

export function renderTaskRow(task, opts = {}) {
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const late = isOverdue(task, today);
  const range = formatRange(task.start_date, task.due_date);
  const statusMod = task.status === 'done' ? 'done' : task.status === 'doing' ? 'doing' : 'todo';

  const tags = [];
  if (!opts.hideProject && task.project_name) {
    tags.push(`<span class="pl-tag pl-tag--project">${escapeHtml(task.project_name)}</span>`);
  }
  if (!opts.hideProject && task.workspace_name) {
    const { fill, text } = fillAndText(task.workspace_colour || PALETTE.primary);
    tags.push(
      `<span class="pl-tag" style="background:${fill};color:${text}">` +
      `${escapeHtml(task.workspace_name)}</span>`,
    );
  }
  if (range) {
    tags.push(
      `<span class="pl-tag ${late ? 'pl-tag--late' : 'pl-tag--due'}">` +
      `${late ? 'Overdue · ' : ''}${escapeHtml(range)}</span>`,
    );
  }
  if (task.owner && task.owner !== 'Kristan') {
    tags.push(`<span class="pl-tag">${escapeHtml(task.owner)}</span>`);
  }
  // blocking_count is populated in a later plan, where Today ranks blockers first.
  // Until then it is undefined and this tag simply never renders.
  if (task.blocking_count > 0) {
    tags.push('<span class="pl-tag pl-tag--late">Blocking</span>');
  }

  return (
    `<div class="pl-task${task.status === 'done' ? ' pl-task--done' : ''}" ` +
    `data-task="${escapeHtml(task.id)}">` +
    `<button class="pl-check pl-check--${statusMod}" data-cycle="${escapeHtml(task.id)}" ` +
    `aria-label="Change status"></button>` +
    `<div class="pl-task__body">` +
    `<div class="pl-task__title">${escapeHtml(task.title)}</div>` +
    `<div class="pl-tags">${tags.join('')}</div>` +
    `</div></div>`
  );
}

function progress(tasks) {
  const done = tasks.filter((t) => t.status === 'done').length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  return { done, total: tasks.length, pct };
}

export function renderPhaseSection(phase, tasks, colour) {
  const { done, total } = progress(tasks);
  // windowLabel lets the caller pass a phrase ("No phase set") where there are no dates.
  const window = phase.windowLabel ?? formatRange(phase.start_date, phase.end_date);
  return (
    `<section class="pl-phase">` +
    `<header class="pl-phase__head">` +
    `<span class="pl-phase__window" style="color:${ink(colour)}">${escapeHtml(window)}</span>` +
    `<h3 class="pl-phase__name">${escapeHtml(phase.name)}</h3>` +
    `<span class="pl-phase__count">${done}/${total} done</span>` +
    `</header>` +
    tasks.map((t) => renderTaskRow(t, { hideProject: true })).join('') +
    `</section>`
  );
}

/** The working view: every task under its project, then its phase. */
export function renderProjectList(projects, phases, tasks) {
  return projects.map((project) => {
    const mine = tasks.filter((t) => t.project_id === project.id);
    const { done, total, pct } = progress(mine);
    const colour = project.colour || PALETTE.primary;

    const ordered = phases
      .filter((ph) => ph.project_id === project.id)
      .sort((a, b) => a.sort_order - b.sort_order);

    const sections = ordered
      .map((ph) => [ph, mine.filter((t) => t.phase_id === ph.id)])
      .filter(([, items]) => items.length > 0)
      .map(([ph, items]) => renderPhaseSection(ph, items, colour))
      .join('');

    const loose = mine.filter((t) => !t.phase_id);
    const other = loose.length
      ? renderPhaseSection({ name: 'Other', windowLabel: 'No phase set' }, loose, colour)
      : '';

    return (
      `<div class="pl-project">` +
      `<header class="pl-project__head">` +
      `<span class="pl-dot" style="background:${escapeHtml(colour)}"></span>` +
      `<h2 class="pl-project__name">${escapeHtml(project.name)}</h2>` +
      `<span class="pl-project__count">${done} of ${total} done · ${pct}%</span>` +
      `</header>` +
      `<div class="pl-bar"><span style="width:${pct}%;background:${escapeHtml(colour)}"></span></div>` +
      sections + other +
      `</div>`
    );
  }).join('');
}

export function renderProjectCard(project, stats) {
  const colour = project.colour || PALETTE.primary;
  const where = project.workspace_name ? escapeHtml(project.workspace_name) : '';
  return (
    `<article class="pl-projcard" data-project="${escapeHtml(project.id)}">` +
    `<span class="pl-projcard__stripe" style="background:${escapeHtml(colour)}"></span>` +
    `<h3 class="pl-projcard__name">${escapeHtml(project.name)}</h3>` +
    (where ? `<p class="pl-projcard__where">` +
      `<span class="pl-dot" style="background:${escapeHtml(colour)}"></span>${where}</p>` : '') +
    `<div class="pl-bar"><span style="width:${stats.pct}%;background:${escapeHtml(colour)}"></span></div>` +
    `<div class="pl-projcard__foot">` +
    `<span>${stats.done} of ${stats.total} done</span>` +
    `<span>${escapeHtml(formatDate(project.due_date))}</span>` +
    `</div>` +
    (stats.currentPhase
      ? `<div class="pl-projcard__phase"><b>Current phase</b>${escapeHtml(stats.currentPhase)}</div>` : '') +
    (stats.nextAction
      ? `<div class="pl-projcard__next"><b>Next up</b>${escapeHtml(stats.nextAction)}</div>` : '') +
    `</article>`
  );
}

export function renderProjectCards(projects, statsById, lifeAreas) {
  return lifeAreas.map((area) => {
    const mine = projects.filter((p) => p.life_area_key === area.key);
    if (!mine.length) return '';
    return (
      `<section class="pl-area">` +
      `<header class="pl-area__head">` +
      `<h2 class="pl-area__name">${escapeHtml(area.name)}</h2>` +
      `<span class="pl-area__count">${mine.length} active</span>` +
      `</header>` +
      `<div class="pl-projgrid">` +
      mine.map((p) => renderProjectCard(p, statsById[p.id] ?? { done: 0, total: 0, pct: 0 })).join('') +
      `</div></section>`
    );
  }).join('');
}

const STATUS_LABELS = { todo: 'Not started', doing: 'In progress', done: 'Done' };

function options(items, selectedId, blank) {
  const head = blank ? `<option value="">${escapeHtml(blank)}</option>` : '';
  return head + items.map((i) =>
    `<option value="${escapeHtml(i.id)}"${i.id === selectedId ? ' selected' : ''}>` +
    `${escapeHtml(i.name)}</option>`).join('');
}

/** One drawer, opened from anywhere. Same markup whatever the caller. */
export function renderDrawer(task, refs) {
  const phasesForProject = refs.phases.filter((p) => p.project_id === task.project_id);
  return (
    `<div class="pl-drawer__top">` +
    `<div><div class="pl-eyebrow">Task</div>` +
    `<h2 class="pl-drawer__title">${escapeHtml(task.title)}</h2></div>` +
    `<button class="pl-drawer__close" data-close>✕</button></div>` +

    `<div class="pl-field"><label>Status</label><div class="pl-toggle">` +
    Object.entries(STATUS_LABELS).map(([key, label]) =>
      `<button data-status="${key}" class="${task.status === key ? 'is-on' : ''}">` +
      `${label}</button>`).join('') +
    `</div></div>` +

    `<div class="pl-field"><label>Title</label>` +
    `<input class="pl-field__ctl" id="d-title" value="${escapeHtml(task.title)}"></div>` +

    `<div class="pl-field"><label>Responsible</label>` +
    `<select class="pl-field__ctl" id="d-owner">` +
    refs.owners.map((o) =>
      `<option${o === task.owner ? ' selected' : ''}>${escapeHtml(o)}</option>`).join('') +
    `</select></div>` +

    `<div class="pl-field__pair">` +
    `<div class="pl-field"><label>Project</label>` +
    `<select class="pl-field__ctl" id="d-project">${options(refs.projects, task.project_id)}</select></div>` +
    `<div class="pl-field"><label>Phase</label>` +
    `<select class="pl-field__ctl" id="d-phase">${options(phasesForProject, task.phase_id, 'No phase')}</select></div>` +
    `</div>` +

    `<div class="pl-field__pair">` +
    `<div class="pl-field"><label>Start</label>` +
    `<input class="pl-field__ctl" id="d-start" type="date" value="${escapeHtml(task.start_date ?? '')}"></div>` +
    `<div class="pl-field"><label>Due</label>` +
    `<input class="pl-field__ctl" id="d-due" type="date" value="${escapeHtml(task.due_date ?? '')}"></div>` +
    `</div>` +

    `<div class="pl-field"><label>Notes</label>` +
    `<textarea class="pl-field__ctl" id="d-notes" rows="3">${escapeHtml(task.notes ?? '')}</textarea></div>` +

    `<button class="pl-btn" id="d-save" style="width:100%">Save</button>` +
    `<button class="pl-btn pl-btn--ghost" data-archive="${escapeHtml(task.id)}" ` +
    `style="width:100%;margin-top:8px">Archive this task</button>`
  );
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Parsed as UTC so a date-only string cannot shift a day for a non-UTC reader. */
function longDate(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

function tile(value, label, opts = {}) {
  return `<div class="pl-tile${opts.feature ? ' pl-tile--feature' : ''}">` +
    `<div class="pl-tile__num"${opts.colour ? ` style="color:${opts.colour}"` : ''}>${escapeHtml(value)}</div>` +
    `<div class="pl-tile__label">${escapeHtml(label)}</div></div>`;
}

export function renderToday(brief, today) {
  const { blocking, overdue, dueToday, counts, countdown, movement } = brief;

  const movementWords = movement.total
    ? `finished ${movement.completed}, started ${movement.started}, added ${movement.created}`
    : 'nothing logged';

  const nothingUrgent = !blocking.length && !overdue.length && !dueToday.length;

  return (
    `<div class="pl-head">` +
    `<div><div class="pl-eyebrow">Today</div>` +
    `<h1>${escapeHtml(longDate(today))}</h1>` +
    `<p class="pl-head__sub">${counts.doing} in progress · ${counts.overdue} overdue` +
    (countdown ? ` · ${countdown.days} days to ${escapeHtml(countdown.name)}` : '') +
    `</p></div></div>` +

    `<div class="pl-deck">` +
    `<div class="pl-deck__main">` +

    (blocking.length
      ? `<section class="pl-blocking">` +
        `<h2 class="pl-blocking__title">Blocking other work — do these first</h2>` +
        blocking.map((t) =>
          `<div class="pl-blocking__row" data-task="${escapeHtml(t.id)}">` +
          `${escapeHtml(t.title)} <span class="pl-blocking__count">blocking ${t.blocking_count}</span>` +
          `</div>`).join('') +
        `</section>`
      : '') +

    (nothingUrgent
      ? `<div class="pl-empty">Nothing due today. The next thing is ahead of you, not behind.</div>`
      : '') +

    (dueToday.length
      ? `<h2 class="pl-section">Due today</h2>` + dueToday.map((t) => renderTaskRow(t, { today })).join('')
      : '') +

    (overdue.length
      ? `<h2 class="pl-section">Overdue</h2>` + overdue.map((t) => renderTaskRow(t, { today })).join('')
      : '') +

    `</div>` +

    `<div class="pl-deck__side">` +
    (countdown
      ? tile(String(countdown.days), `days to ${countdown.name}`, { feature: true })
      : tile('—', 'no milestone set')) +
    tile(String(counts.done), 'done') +
    tile(String(counts.doing), 'in progress') +
    tile(String(counts.overdue), 'overdue', { colour: 'var(--pl-overdue)' }) +
    `<div class="pl-tile pl-tile--wide">` +
    `<div class="pl-tile__label">Yesterday you</div>` +
    `<div class="pl-tile__words">${escapeHtml(movementWords)}</div></div>` +
    `</div></div>`
  );
}

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * A calendar item. Milestones get a solid fill — bright, via fillAndText, so the
 * palette is never darkened into mustard. Everything else is text on a 13% tint,
 * which needs the ink twin or it cannot be read.
 */
export function renderCalItem(item) {
  const colour = item.colour || PALETTE.primary;
  const attrs = `data-task="${escapeHtml(item.id)}"`;

  if (item.kind === 'milestone') {
    const { fill, text } = fillAndText(colour);
    return `<div class="pl-cal__item pl-cal__item--ms" style="background:${fill};color:${text}" ${attrs}>` +
      `★ ${escapeHtml(item.title)}</div>`;
  }

  const done = item.kind === 'done';
  return `<div class="pl-cal__item${done ? ' pl-cal__item--done' : ''}" ` +
    `style="background:${colour}22;color:${ink(colour)}" ${attrs}>` +
    `<span class="pl-cal__dot">●</span>${escapeHtml(item.title)}</div>`;
}

export function renderMonth(cells, itemsByDay, today) {
  return `<div class="pl-month">` +
    DOW.map((d) => `<div class="pl-month__dow">${d}</div>`).join('') +
    cells.map((c) => {
      const items = itemsByDay[c.iso] ?? [];
      return `<div class="pl-day${c.inMonth ? '' : ' pl-day--dim'}` +
        `${c.iso === today ? ' pl-day--today' : ''}" data-date="${c.iso}">` +
        `<div class="pl-day__n">${c.day}</div>` +
        items.map(renderCalItem).join('') +
        `</div>`;
    }).join('') +
    `</div>`;
}

export function renderWeek(days, itemsByDay, today) {
  return `<div class="pl-wk">` +
    days.map((d) => {
      const items = itemsByDay[d.iso] ?? [];
      return `<div class="pl-wk__day${d.iso === today ? ' pl-wk__day--today' : ''}">` +
        `<div class="pl-wk__label">${DOW[(new Date(`${d.iso}T00:00:00Z`).getUTCDay() + 6) % 7]}` +
        `<small>${d.day} ${MONTHS[d.month - 1]}</small></div>` +
        `<div class="pl-wk__body">` +
        (items.length ? items.map(renderCalItem).join('')
          : `<div class="pl-wk__empty">Nothing scheduled</div>`) +
        `</div></div>`;
    }).join('') +
    `</div>`;
}

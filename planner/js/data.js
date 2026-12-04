// Data access. Every function takes `db` (a supabase client) as its first arg,
// so the browser passes its session client and tests pass the admin client.

export async function getLifeAreas(db) {
  const { data } = await db.from('life_areas')
    .select('id, key, name, colour, sort_order').order('sort_order');
  return data ?? [];
}

export async function getWorkspaces(db) {
  const { data } = await db.from('workspaces')
    .select('id, name, colour, parent_id, status, sort_order')
    .eq('status', 'active').order('sort_order');
  return data ?? [];
}

/** Projects with life area key and workspace name/colour flattened on. */
export async function getProjects(db) {
  const { data } = await db.from('projects')
    .select('id, name, status, start_date, due_date, sort_order, ' +
            'life_areas(key, name, colour), workspaces(name, colour)')
    .neq('status', 'archived')
    .order('sort_order');
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
    start_date: p.start_date,
    due_date: p.due_date,
    life_area_key: p.life_areas?.key ?? null,
    life_area_name: p.life_areas?.name ?? null,
    workspace_name: p.workspaces?.name ?? null,
    // A project wears its client's colour when it has one, else its area's.
    colour: p.workspaces?.colour ?? p.life_areas?.colour ?? null,
  }));
}

export async function getPhases(db, projectId) {
  let q = db.from('phases').select('id, project_id, name, start_date, end_date, sort_order');
  if (projectId) q = q.eq('project_id', projectId);
  const { data } = await q.order('sort_order');
  return data ?? [];
}

/** Live tasks. `archived` rows never come back — archive is how deletion works here. */
export async function getTasks(db, { projectId } = {}) {
  let q = db.from('tasks')
    .select('id, project_id, phase_id, title, status, owner, start_date, due_date, notes, sort_order')
    .eq('archived', false);
  if (projectId) q = q.eq('project_id', projectId);
  const { data } = await q.order('due_date', { ascending: true, nullsFirst: false });
  return data ?? [];
}

/** Per-project counts plus the soonest-due open task. Pure — no network. */
export function projectStats(tasks, phases) {
  const byProject = {};
  for (const t of tasks) {
    const s = (byProject[t.project_id] ??= { done: 0, total: 0, pct: 0, open: [] });
    s.total += 1;
    if (t.status === 'done') s.done += 1;
    else s.open.push(t);
  }
  for (const [projectId, s] of Object.entries(byProject)) {
    s.pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
    s.open.sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'));
    s.nextAction = s.open[0]?.title ?? null;
    const phase = phases.find((p) => p.project_id === projectId && p.id === s.open[0]?.phase_id);
    s.currentPhase = phase?.name ?? null;
    delete s.open;
  }
  return byProject;
}

/** Clicking the status circle walks this cycle. */
export const NEXT_STATUS = { todo: 'doing', doing: 'done', done: 'todo' };

export async function logActivity(db, { entityType, entityId, action, detail }) {
  await db.from('activity_log').insert({
    entity_type: entityType, entity_id: entityId, action, detail: detail ?? null,
  });
}

export async function getActivity(db, { entityId, since } = {}) {
  let q = db.from('activity_log').select('id, entity_type, entity_id, action, detail, created_at');
  if (entityId) q = q.eq('entity_id', entityId);
  if (since) q = q.gte('created_at', since);
  const { data } = await q.order('created_at', { ascending: false });
  return data ?? [];
}

export async function createTask(db, fields) {
  const { data, error } = await db.from('tasks').insert(fields).select().single();
  if (error) throw new Error(`createTask failed: ${error.message}`);
  await logActivity(db, {
    entityType: 'task', entityId: data.id, action: 'created', detail: data.title,
  });
  return data;
}

export async function updateTask(db, taskId, fields) {
  const { data, error } = await db.from('tasks')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', taskId).select().single();
  if (error) throw new Error(`updateTask failed: ${error.message}`);
  await logActivity(db, {
    entityType: 'task', entityId: taskId, action: 'updated', detail: Object.keys(fields).join(', '),
  });
  return data;
}

/** Advance one step. Takes the current status so the caller never round-trips first. */
export async function cycleTaskStatus(db, taskId, currentStatus) {
  const next = NEXT_STATUS[currentStatus] ?? 'doing';
  const { data, error } = await db.from('tasks')
    .update({ status: next, updated_at: new Date().toISOString() })
    .eq('id', taskId).select().single();
  if (error) throw new Error(`cycleTaskStatus failed: ${error.message}`);
  await logActivity(db, {
    entityType: 'task', entityId: taskId, action: 'status', detail: `${currentStatus} → ${next}`,
  });
  return data;
}

/** Nothing is hard-deleted. Archive is the only removal. */
export async function archiveTask(db, taskId) {
  const { error } = await db.from('tasks')
    .update({ archived: true, updated_at: new Date().toISOString() }).eq('id', taskId);
  if (error) throw new Error(`archiveTask failed: ${error.message}`);
  await logActivity(db, { entityType: 'task', entityId: taskId, action: 'archived' });
}

/** Records that `blockerId` must finish before `blockedId` can start. */
export async function addBlock(db, blockerId, blockedId) {
  const { error } = await db.from('task_blocks')
    .insert({ blocker_id: blockerId, blocked_id: blockedId });
  if (error) throw new Error(`addBlock failed: ${error.message}`);
}

export async function removeBlock(db, blockerId, blockedId) {
  const { error } = await db.from('task_blocks').delete()
    .eq('blocker_id', blockerId).eq('blocked_id', blockedId);
  if (error) throw new Error(`removeBlock failed: ${error.message}`);
}

export async function getBlocks(db) {
  const { data } = await db.from('task_blocks').select('id, blocker_id, blocked_id');
  return data ?? [];
}

/**
 * Annotate each task with how many others it is holding up. Pure.
 * A done task blocks nothing — finishing it is precisely what unblocks the rest —
 * so its count is zero regardless of what rows exist.
 */
export function withBlockingCounts(tasks, blocks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const counts = new Map();
  for (const b of blocks) {
    const blocker = byId.get(b.blocker_id);
    if (!blocker || blocker.status === 'done') continue;
    counts.set(b.blocker_id, (counts.get(b.blocker_id) ?? 0) + 1);
  }
  return tasks.map((t) => ({ ...t, blocking_count: counts.get(t.id) ?? 0 }));
}

export async function getMilestones(db) {
  const { data } = await db.from('milestones')
    .select('id, project_id, name, due_date').order('due_date');
  return data ?? [];
}

export async function createMilestone(db, fields) {
  const { data, error } = await db.from('milestones').insert(fields).select().single();
  if (error) throw new Error(`createMilestone failed: ${error.message}`);
  return data;
}

/**
 * Whole days from `today` to `iso`. Both are date-only strings, parsed as UTC so
 * a timezone can never shift the answer by one — the bug that makes countdowns
 * disagree with the calendar next to them.
 */
export function daysUntil(iso, today) {
  const a = Date.parse(`${iso}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  return Math.round((a - b) / 86400000);
}

/** The soonest milestone not yet past. Today counts as ahead. */
export function nextMilestone(milestones, today) {
  const ahead = milestones
    .filter((m) => m.due_date >= today)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  return ahead[0] ?? null;
}

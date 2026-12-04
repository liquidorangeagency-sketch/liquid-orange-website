import { db, currentUser, sendMagicLink } from './supabaseClient.js';
import {
  getLifeAreas, getProjects, getPhases, getTasks, projectStats,
  cycleTaskStatus, updateTask, archiveTask,
  getBlocks, withBlockingCounts, getMilestones, getActivity,
} from './data.js';
import {
  renderProjectCards, renderProjectList, renderDrawer,
  renderToday, renderMonth, renderWeek,
} from './render.js';
import { buildBrief } from './today.js';
import { calendarItems, monthCells, weekDays } from './calendar.js';

const OWNERS = ['Kristan', 'Sister (admin)'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const PALETTE_FALLBACK = '#DE3566';

const state = {
  view: 'today',        // 'today' | 'calendar' | 'projects'
  projMode: 'cards',    // 'cards' | 'list'
  calMode: 'month',     // 'month' | 'week'
  calOwner: null,       // null = everything
  areas: [], projects: [], phases: [], tasks: [], blocks: [], milestones: [], activity: [],
};

/**
 * Today as an ISO date in LOCAL terms — this is the user's "today", not UTC's.
 * The calendar's internals are UTC (so a date-only string never shifts a day),
 * but which day *is* today depends on where she is standing.
 */
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const $ = (id) => document.getElementById(id);

async function loadAll() {
  const since = new Date(Date.now() - 2 * 86400000).toISOString();
  const [areas, projects, phases, rawTasks, blocks, milestones, activity] = await Promise.all([
    getLifeAreas(db), getProjects(db), getPhases(db), getTasks(db),
    getBlocks(db), getMilestones(db), getActivity(db, { since }),
  ]);
  Object.assign(state, {
    areas, projects, phases, blocks, milestones, activity,
    tasks: withBlockingCounts(rawTasks, blocks),
  });
}

function renderProjects() {
  const body = state.projMode === 'list'
    ? renderProjectList(state.projects, state.phases, state.tasks)
    : renderProjectCards(state.projects, projectStats(state.tasks, state.phases), state.areas);

  return `
    <div class="pl-head">
      <div>
        <div class="pl-eyebrow">Projects</div>
        <h1>Everything on the go</h1>
        <p class="pl-head__sub">Cards for the overview, list for the detail — every task under its project and phase.</p>
      </div>
      <div class="pl-head__actions">
        <div class="pl-toggle">
          <button class="${state.projMode === 'cards' ? 'is-on' : ''}" data-mode="cards">Cards</button>
          <button class="${state.projMode === 'list' ? 'is-on' : ''}" data-mode="list">List</button>
        </div>
      </div>
    </div>
    ${body || '<p class="pl-head__sub">No projects yet. Run <code>node scripts/seed.mjs</code>.</p>'}`;
}

function renderTodayView() {
  const today = todayIso();
  return renderToday(
    buildBrief({
      tasks: state.tasks, milestones: state.milestones,
      activity: state.activity, today,
    }),
    today,
  );
}

function renderCalendarView() {
  const today = todayIso();
  const items = calendarItems({
    tasks: state.tasks, milestones: state.milestones,
    projects: state.projects, owner: state.calOwner,
  });

  // One chip per thing that can own work: clients under Business, life areas elsewhere.
  const owners = [
    ...new Set(state.projects.map((p) => p.workspace_name ?? p.life_area_key).filter(Boolean)),
  ];
  const colourFor = (o) => state.projects
    .find((p) => (p.workspace_name ?? p.life_area_key) === o)?.colour ?? PALETTE_FALLBACK;

  const [y, m] = today.split('-').map(Number);
  const grid = state.calMode === 'month'
    ? renderMonth(monthCells(y, m), items, today)
    : renderWeek(weekDays(today), items, today);

  const total = Object.values(items).flat().length;

  return `
    <div class="pl-head">
      <div><div class="pl-eyebrow">Calendar</div>
      <h1>${MONTH_NAMES[m - 1]} ${y}</h1>
      <p class="pl-head__sub">Everything on one grid — deadlines and milestones, colour-coded by client.</p></div>
      <div class="pl-head__actions">
        <div class="pl-toggle">
          <button class="${state.calMode === 'month' ? 'is-on' : ''}" data-cal="month">Month</button>
          <button class="${state.calMode === 'week' ? 'is-on' : ''}" data-cal="week">Week</button>
        </div>
      </div>
    </div>
    <div class="pl-chips">
      <button class="pl-chip ${state.calOwner ? '' : 'is-on'}" data-owner="">Everything</button>
      ${owners.map((o) => `<button class="pl-chip ${state.calOwner === o ? 'is-on' : ''}" data-owner="${o}">
        <span class="pl-chip__dot" style="background:${colourFor(o)}"></span>${o}</button>`).join('')}
    </div>
    ${grid}
    <div class="pl-legend"><span>● task due</span><span>★ milestone</span>
      <span style="margin-left:auto">${total} item${total === 1 ? '' : 's'} shown</span></div>`;
}

function render() {
  const views = {
    today: renderTodayView,
    calendar: renderCalendarView,
    projects: renderProjects,
  };
  $('main').innerHTML = views[state.view]();
  document.querySelectorAll('#nav button').forEach((b) => {
    b.classList.toggle('is-on', b.dataset.view === state.view);
  });
}

/* ---------- drawer ---------- */

function openDrawer(task) {
  $('drawer').innerHTML = renderDrawer(task, {
    projects: state.projects, phases: state.phases, areas: state.areas, owners: OWNERS,
  });
  // A distinct attribute from the rows' `data-task`, so a click inside the drawer
  // can never be mistaken for a click on a task row.
  $('drawer').dataset.drawerTask = task.id;
  $('drawer').classList.add('is-on');
  $('scrim').classList.add('is-on');
}

function closeDrawer() {
  $('drawer').classList.remove('is-on');
  $('scrim').classList.remove('is-on');
  delete $('drawer').dataset.drawerTask;
}

function localTask(id) {
  return state.tasks.find((t) => t.id === id);
}

async function saveDrawer() {
  const id = $('drawer').dataset.drawerTask;
  const updated = await updateTask(db, id, {
    title: $('d-title').value.trim(),
    owner: $('d-owner').value,
    project_id: $('d-project').value,
    phase_id: $('d-phase').value || null,
    start_date: $('d-start').value || null,
    due_date: $('d-due').value || null,
    notes: $('d-notes').value.trim() || null,
  });
  Object.assign(localTask(id), updated);
  closeDrawer();
  render();
}

/* ---------- events ---------- */

document.addEventListener('click', async (e) => {
  const mode = e.target.closest('[data-mode]');
  if (mode) { state.projMode = mode.dataset.mode; render(); return; }

  const nav = e.target.closest('[data-view]');
  if (nav) { state.view = nav.dataset.view; render(); return; }

  const cal = e.target.closest('[data-cal]');
  if (cal) { state.calMode = cal.dataset.cal; render(); return; }

  const owner = e.target.closest('[data-owner]');
  if (owner) { state.calOwner = owner.dataset.owner || null; render(); return; }

  // Must precede the row handler, or clicking the circle would also open the drawer.
  const cycle = e.target.closest('[data-cycle]');
  if (cycle) {
    const task = localTask(cycle.dataset.cycle);
    if (!task) return;
    const updated = await cycleTaskStatus(db, task.id, task.status);
    task.status = updated.status;
    render();
    return;
  }

  if (e.target.closest('[data-close]')) { closeDrawer(); return; }

  const archive = e.target.closest('[data-archive]');
  if (archive) {
    const id = archive.dataset.archive;
    await archiveTask(db, id);
    state.tasks = state.tasks.filter((t) => t.id !== id);
    closeDrawer();
    render();
    return;
  }

  if (e.target.closest('#d-save')) { await saveDrawer(); return; }

  const status = e.target.closest('[data-status]');
  if (status) {
    const id = $('drawer').dataset.drawerTask;
    const updated = await updateTask(db, id, { status: status.dataset.status });
    Object.assign(localTask(id), updated);
    openDrawer(localTask(id));   // re-render so the new status shows as selected
    render();
    return;
  }

  const row = e.target.closest('[data-task]');
  if (row) {
    const task = localTask(row.dataset.task);
    if (task) openDrawer(task);
  }
});

$('scrim').addEventListener('click', closeDrawer);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

/* ---------- start ---------- */

async function start() {
  const user = await currentUser();
  if (!user) {
    // Magic link: no password exists to set, store or leak. Clicking the emailed
    // link returns to this page already authenticated, so start() runs again.
    $('main').innerHTML = `
      <div class="pl-head"><div><div class="pl-eyebrow">Planner</div><h1>Sign in</h1>
      <p class="pl-head__sub">Enter your email and I'll send you a sign-in link.</p></div></div>
      <div class="pl-field"><label>Email</label>
        <input class="pl-field__ctl" id="email" type="email" autocomplete="email"></div>
      <button class="pl-btn" id="signin">Email me a link</button>
      <p class="pl-head__sub" id="msg"></p>`;
    $('signin').addEventListener('click', async () => {
      const email = $('email').value.trim();
      if (!email) return;
      $('signin').disabled = true;
      try {
        await sendMagicLink(email);
        $('msg').textContent = `Link sent to ${email}. Check your inbox, then come back here.`;
      } catch (err) {
        $('msg').textContent = err.message;
        $('signin').disabled = false;
      }
    });
    return;
  }
  await loadAll();
  render();
}

// Returning from a magic link changes the auth state after the page has loaded.
db.auth.onAuthStateChange((event) => { if (event === 'SIGNED_IN') start(); });

start();

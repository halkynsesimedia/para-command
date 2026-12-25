import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	parseDateValue,
	parseFrontmatter,
	parseLinkText,
	parseMinutesValue,
	parseTimeValue,
} from '../src/data/schema';
import { computePlacementFix } from '../src/data/paths';
import {
	buildSnapshot,
	inboxCount,
	isStandaloneTask,
	nextTask,
	overdueTasks,
	placementIssues,
	projectProgress,
	staleProjects,
	stuckProjects,
	subtaskProgress,
	subtasksOf,
	tasksForDay,
	unassignedTasks,
	wipState,
} from '../src/data/selectors';
import { DEFAULT_SETTINGS, mergeSettings, resolvePomodoro } from '../src/settings/settings';
import type { ParaItem } from '../src/types';
import {
	addDays,
	DAY_MS,
	dayHeadingLabel,
	daysBetween,
	isValidISODate,
	weekDaysOf,
} from '../src/utils/dates';
import { extractExcerpt } from '../src/utils/excerpt';
import { formatDueBadge, formatMinutes } from '../src/utils/format';
import { nextOccurrenceISO } from '../src/utils/recurrence';
import {
	completePhase,
	createIdleState,
	formatClock,
	remainingMsAt,
	remainingRatioAt,
	sanitizeTimerState,
	startFocus,
	togglePause,
} from '../src/focus/timer';
import {
	buildFocusClusters,
	dateBoundsForRange,
	layoutClusters,
} from '../src/data/focusMap';

const FOLDERS = DEFAULT_SETTINGS.folders;

describe('dates', () => {
	it('validates real calendar dates', () => {
		assert.equal(isValidISODate('2026-12-21'), true);
		assert.equal(isValidISODate('2026-02-29'), false);
		assert.equal(isValidISODate('2024-02-29'), true);
		assert.equal(isValidISODate('21.12.2026'), false);
	});

	it('adds days and calculates day differences', () => {
		assert.equal(addDays('2026-12-21', 10), '2026-12-31');
		assert.equal(addDays('2026-12-31', 2), '2027-01-02');
		assert.equal(daysBetween('2026-12-21', '2026-12-30'), 9);
		assert.equal(daysBetween('2026-12-30', '2026-12-21'), -9);
	});

	it('builds Monday-Sunday week strip and Turkish day headings', () => {
		const days = weekDaysOf('2026-12-21'); // Monday
		assert.equal(days.length, 7);
		assert.equal(days[0]?.iso, '2026-12-21');
		assert.equal(days[0]?.shortLabel, 'Pzt');
		assert.equal(days[6]?.iso, '2026-12-27');
		assert.equal(days[6]?.shortLabel, 'Paz');
		assert.equal(dayHeadingLabel('2026-12-21', '2026-12-21'), 'BUGÜN');
		assert.equal(dayHeadingLabel('2026-12-22', '2026-12-21'), 'YARIN');
		assert.equal(dayHeadingLabel('2026-12-23', '2026-12-21'), 'ÇARŞAMBA');
	});
});

describe('schema', () => {
	it('ignores notes without para or task type', () => {
		assert.equal(parseFrontmatter(null), null);
		assert.equal(parseFrontmatter({ tags: ['note'] }), null);
	});

	it('parses Turkish and English PARA synonyms and links', () => {
		const res = parseFrontmatter({
			Para: 'Proje',
			STATUS: 'Aktif',
			Area: '[[Sağlık#Hedef|Sağlık Alanı]]',
			due: '30.12.2026',
			next_action: 'Eski adım',
		});
		assert.ok(res && res.kind === 'container');
		assert.equal(res.para, 'project');
		assert.equal(res.status, 'active');
		assert.equal(res.areaLink, 'Sağlık');
		assert.equal(res.due, '2026-12-30');
		assert.equal(res.legacyNextAction, 'Eski adım');
		assert.equal(res.issues.length, 0);
	});

	it('reports issues for unknown values instead of dropping silently', () => {
		const res = parseFrontmatter({
			para: 'unknown_bucket',
			due: '2026-13-40',
			status: 'weird',
		});
		assert.ok(res && res.kind === 'container');
		assert.equal(res.para, 'inbox');
		assert.equal(res.due, undefined);
		assert.equal(res.status, 'active');
		assert.equal(res.issues.length, 3);
	});

	it('parses tasks including flexible durations, times, and unquoted wikilinks', () => {
		const res = parseFrontmatter({
			type: 'görev',
			project: [['10K hazırlığı']],
			status: 'in_progress',
			scheduled: '2026-12-21T08:00:00Z',
			time: '7:30',
			estimate: '1h30m',
			pomodoros: '2',
			spent: '45 dk',
			priority: 'yüksek',
		});
		assert.ok(res && res.kind === 'task');
		assert.equal(res.projectLink, '10K hazırlığı');
		assert.equal(res.status, 'doing');
		assert.equal(res.scheduled, '2026-12-21');
		assert.equal(res.time, '07:30');
		assert.equal(res.estimate, 90);
		assert.equal(res.pomodoros, 2);
		assert.equal(res.spent, 45);
		assert.equal(res.priority, 1);
		assert.equal(res.issues.length, 0);
	});

	it('parses helper formats cleanly', () => {
		assert.equal(parseLinkText('[[Note.md|Alias]]'), 'Note');
		assert.equal(parseDateValue('05/01/2027'), '2027-01-05');
		assert.equal(parseTimeValue('24:00'), undefined);
		assert.equal(parseMinutesValue('1.5 saat'), 90);
		assert.equal(parseMinutesValue(25), 25);
	});
});

describe('paths and placement', () => {
	it('accepts properly placed project folder notes and nested tasks', () => {
		const project: ParaItem = {
			kind: 'container',
			para: 'project',
			status: 'active',
			path: '1 Projects/10K/10K.md',
			basename: '10K',
			parent: '1 Projects/10K',
			mtime: 1000,
			issues: [],
		};
		const task: ParaItem = {
			kind: 'task',
			status: 'todo',
			projectLink: '10K',
			projectPath: project.path,
			pomodoros: 0,
			spent: 0,
			path: '1 Projects/10K/Tasks/Run.md',
			basename: 'Run',
			parent: '1 Projects/10K/Tasks',
			mtime: 1000,
			issues: [],
		};
		const byPath = new Map<string, ParaItem>([
			[project.path, project],
			[task.path, task],
		]);
		assert.equal(computePlacementFix(project, byPath, FOLDERS), null);
		assert.equal(computePlacementFix(task, byPath, FOLDERS), null);
	});

	it('suggests moving misplaced project folder note and task', () => {
		const project: ParaItem = {
			kind: 'container',
			para: 'project',
			status: 'active',
			path: '0 Inbox/10K.md',
			basename: '10K',
			parent: '0 Inbox',
			mtime: 1000,
			issues: [],
		};
		const archivedProject: ParaItem = {
			kind: 'container',
			para: 'archive',
			status: 'done',
			path: '1 Projects/Old/Old.md',
			basename: 'Old',
			parent: '1 Projects/Old',
			mtime: 1000,
			issues: [],
		};
		const byPath = new Map<string, ParaItem>([
			[project.path, project],
			[archivedProject.path, archivedProject],
		]);
		const pFix = computePlacementFix(project, byPath, FOLDERS);
		assert.deepEqual(pFix, {
			sourcePath: '0 Inbox/10K.md',
			targetPath: '1 Projects/10K/10K.md',
			isFolder: false,
			reason: 'Proje kendi klasöründe değil.',
		});
		const aFix = computePlacementFix(archivedProject, byPath, FOLDERS);
		assert.deepEqual(aFix, {
			sourcePath: '1 Projects/Old',
			targetPath: '4 Archive/Old',
			isFolder: true,
			reason: 'Not 4 Archive klasöründe değil.',
		});
	});
});

describe('selectors', () => {
	it('computes progress, next task, overdue, stuck, stale, inbox and WIP', () => {
		const now = 30 * DAY_MS;
		const items: ParaItem[] = [
			{
				kind: 'container',
				para: 'project',
				status: 'active',
				path: '1 Projects/Alpha/Alpha.md',
				basename: 'Alpha',
				parent: '1 Projects/Alpha',
				mtime: now - 20 * DAY_MS,
				issues: [],
			},
			{
				kind: 'container',
				para: 'project',
				status: 'active',
				path: '1 Projects/Empty/Empty.md',
				basename: 'Empty',
				parent: '1 Projects/Empty',
				mtime: now - 16 * DAY_MS,
				issues: [],
			},
			{
				kind: 'container',
				para: 'inbox',
				status: 'active',
				path: '0 Inbox/Idea.md',
				basename: 'Idea',
				parent: '0 Inbox',
				mtime: now,
				issues: [],
			},
			{
				kind: 'task',
				status: 'done',
				projectLink: 'Alpha',
				pomodoros: 1,
				spent: 25,
				path: '1 Projects/Alpha/Tasks/T1.md',
				basename: 'T1',
				parent: '1 Projects/Alpha/Tasks',
				mtime: now - 2 * DAY_MS,
				issues: [],
			},
			{
				kind: 'task',
				status: 'todo',
				projectLink: 'Alpha',
				scheduled: '2026-12-20',
				pomodoros: 0,
				spent: 0,
				path: '1 Projects/Alpha/Tasks/T2.md',
				basename: 'T2',
				parent: '1 Projects/Alpha/Tasks',
				mtime: now - 5 * DAY_MS,
				issues: [],
			},
			{
				kind: 'task',
				status: 'doing',
				projectLink: 'Alpha',
				pomodoros: 0,
				spent: 0,
				path: '1 Projects/Alpha/Tasks/T3.md',
				basename: 'T3',
				parent: '1 Projects/Alpha/Tasks',
				mtime: now - 1 * DAY_MS,
				issues: [],
			},
			{
				kind: 'task',
				status: 'todo',
				pomodoros: 0,
				spent: 0,
				path: '0 Inbox/Tasks/Loose.md',
				basename: 'Loose',
				parent: '0 Inbox/Tasks',
				mtime: now,
				issues: [],
			},
		];

		const snap = buildSnapshot(items, (link) =>
			link === 'Alpha' ? '1 Projects/Alpha/Alpha.md' : null,
		);

		assert.deepEqual(projectProgress(snap, '1 Projects/Alpha/Alpha.md'), {
			done: 1,
			total: 3,
			ratio: 1 / 3,
		});
		assert.equal(nextTask(snap, '1 Projects/Alpha/Alpha.md')?.basename, 'T3');
		assert.deepEqual(
			stuckProjects(snap).map((p) => p.basename),
			['Empty'],
		);
		assert.deepEqual(
			staleProjects(snap, { now, staleDays: 14 }).map((p) => p.basename),
			['Empty'],
		);
		assert.deepEqual(
			overdueTasks(snap, '2026-12-21').map((t) => t.basename),
			['T2'],
		);
		assert.deepEqual(
			tasksForDay(snap, '2026-12-21', '2026-12-21').map((t) => t.basename),
			['T3'],
		);
		assert.equal(inboxCount(snap), 2);
		assert.deepEqual(wipState(snap, { wipLimit: 1 }), {
			active: 2,
			limit: 1,
			over: true,
		});
		assert.equal(placementIssues(snap, FOLDERS).length, 0);
	});

	it('treats dated or area-linked non-project tasks as standalone instead of inbox items', () => {
		const now = 30 * DAY_MS;
		const parsed = parseFrontmatter({
			type: 'task',
			status: 'todo',
			area: '[[Finans]]',
		});
		assert.equal(parsed?.kind, 'task');
		assert.equal(parsed && parsed.kind === 'task' ? parsed.areaLink : undefined, 'Finans');

		const items: ParaItem[] = [
			{
				kind: 'task',
				status: 'todo',
				pomodoros: 0,
				spent: 0,
				path: '0 Inbox/Tasks/Undecided.md',
				basename: 'Undecided',
				parent: '0 Inbox/Tasks',
				mtime: now,
				issues: [],
			},
			{
				kind: 'task',
				status: 'todo',
				scheduled: '2026-12-26',
				pomodoros: 0,
				spent: 0,
				path: '0 Inbox/Tasks/Dentist.md',
				basename: 'Dentist',
				parent: '0 Inbox/Tasks',
				mtime: now,
				issues: [],
			},
			{
				kind: 'task',
				status: 'todo',
				areaLink: 'Finans',
				pomodoros: 0,
				spent: 0,
				path: '2 Areas/Finans/Bills.md',
				basename: 'Bills',
				parent: '2 Areas/Finans',
				mtime: now,
				issues: [],
			},
		];

		const snap = buildSnapshot(items, () => null);
		const dentist = snap.tasks.find((t) => t.basename === 'Dentist')!;
		const bills = snap.tasks.find((t) => t.basename === 'Bills')!;
		const undecided = snap.tasks.find((t) => t.basename === 'Undecided')!;

		assert.equal(isStandaloneTask(dentist), true);
		assert.equal(isStandaloneTask(bills), true);
		assert.equal(isStandaloneTask(undecided), false);
		assert.deepEqual(
			unassignedTasks(snap).map((t) => t.basename),
			['Undecided'],
		);
		assert.equal(inboxCount(snap), 1);
	});
});

describe('recurring tasks and subtasks', () => {
	it('computes next occurrences including weekday skips and monthly clamping', () => {
		assert.equal(nextOccurrenceISO('2026-12-25', 'daily'), '2026-12-26');
		// 2026-12-25 is Friday -> weekdays jumps to Monday 2026-12-28
		assert.equal(nextOccurrenceISO('2026-12-25', 'weekdays'), '2026-12-28');
		assert.equal(nextOccurrenceISO('2026-12-25', 'weekly'), '2027-01-01');
		assert.equal(nextOccurrenceISO('2026-12-25', 'biweekly'), '2027-01-08');
		// Jan 31 clamped to Feb 28 on non-leap year 2027
		assert.equal(nextOccurrenceISO('2027-01-31', 'monthly'), '2027-02-28');
	});

	it('parses Turkish repeat synonyms and resolves subtask progress', () => {
		const now = 30 * DAY_MS;
		const parsed = parseFrontmatter({
			type: 'task',
			status: 'todo',
			repeat: 'aylık',
			parent: '[[Launch]]',
		});
		assert.equal(parsed?.kind, 'task');
		assert.equal(parsed && parsed.kind === 'task' ? parsed.repeat : undefined, 'monthly');
		assert.equal(parsed && parsed.kind === 'task' ? parsed.parentLink : undefined, 'Launch');

		const items: ParaItem[] = [
			{
				kind: 'task',
				status: 'todo',
				repeat: 'weekly',
				pomodoros: 0,
				spent: 0,
				path: '1 Projects/P/Tasks/Parent.md',
				basename: 'Parent',
				parent: '1 Projects/P/Tasks',
				mtime: now,
				issues: [],
			},
			{
				kind: 'task',
				status: 'done',
				parentLink: 'Parent',
				pomodoros: 0,
				spent: 0,
				path: '1 Projects/P/Tasks/Sub1.md',
				basename: 'Sub1',
				parent: '1 Projects/P/Tasks',
				mtime: now,
				issues: [],
			},
			{
				kind: 'task',
				status: 'todo',
				parentLink: 'Parent',
				pomodoros: 0,
				spent: 0,
				path: '1 Projects/P/Tasks/Sub2.md',
				basename: 'Sub2',
				parent: '1 Projects/P/Tasks',
				mtime: now,
				issues: [],
			},
		];

		const snap = buildSnapshot(items, (link) =>
			link === 'Parent' ? '1 Projects/P/Tasks/Parent.md' : null,
		);
		assert.equal(subtasksOf(snap, '1 Projects/P/Tasks/Parent.md').length, 2);
		assert.deepEqual(subtaskProgress(snap, '1 Projects/P/Tasks/Parent.md'), {
			done: 1,
			total: 2,
			ratio: 0.5,
		});
		const sub2 = snap.tasks.find((t) => t.basename === 'Sub2')!;
		assert.equal(isStandaloneTask(sub2), true);
		assert.equal(unassignedTasks(snap).length, 0);
	});
});

describe('settings', () => {
	it('merges partial settings and resolves pomodoro presets/custom', () => {
		const merged = mergeSettings({
			wipLimit: 9,
			pomodoro: { preset: 'custom', custom: { focus: 40 } },
			folders: { inbox: 'Gelen' },
		});
		assert.equal(merged.wipLimit, 9);
		assert.equal(merged.staleDays, 14);
		assert.equal(merged.folders.inbox, 'Gelen');
		assert.equal(merged.folders.projects, '1 Projects');
		assert.deepEqual(resolvePomodoro(merged), {
			focus: 40,
			shortBreak: 5,
			longBreak: 15,
			sessionsBeforeLong: 4,
		});
		const classic = mergeSettings({ pomodoro: { preset: 'deep' } });
		assert.equal(resolvePomodoro(classic).focus, 50);
	});
});

describe('excerpt', () => {
	it('strips frontmatter and markdown markers and truncates long text', () => {
		const md = '---\npara: inbox\ncreated: 2026-12-21\n---\n# Başlık\n- [ ] İlk fikir\nİkinci satır';
		assert.equal(extractExcerpt(md), 'Başlık İlk fikir İkinci satır');
		assert.equal(extractExcerpt('---\npara: inbox\n---\n'), '');
		const long = 'a '.repeat(100);
		const cut = extractExcerpt(long, 20);
		assert.ok(cut.length <= 20 && cut.endsWith('…'));
	});
});

describe('format', () => {
	it('formats due date countdowns and minutes', () => {
		assert.deepEqual(formatDueBadge('2026-12-19', '2026-12-21'), {
			text: '2 gün geçti',
			urgent: true,
		});
		assert.deepEqual(formatDueBadge('2026-12-21', '2026-12-21'), {
			text: 'Bugün',
			urgent: true,
		});
		assert.deepEqual(formatDueBadge('2026-12-28', '2026-12-21'), {
			text: '7 gün kaldı',
			urgent: false,
		});
		assert.equal(formatMinutes(45), '45 dk');
		assert.equal(formatMinutes(60), '1 sa');
		assert.equal(formatMinutes(95), '1 sa 35 dk');
	});
});

describe('pomodoro timer state machine', () => {
	const durations = { focus: 25, shortBreak: 5, longBreak: 15, sessionsBeforeLong: 2 };

	it('starts, pauses, resumes, and tracks remaining time via endsAt', () => {
		const t0 = 1_000_000;
		const idle = createIdleState(durations);
		assert.equal(formatClock(idle.remainingMs), '25:00');

		const running = startFocus(idle, 'task.md', durations, t0);
		assert.equal(running.phase, 'focus');
		assert.equal(remainingMsAt(running, t0 + 10 * 60_000), 15 * 60_000);
		assert.equal(remainingRatioAt(running, t0 + 12.5 * 60_000), 0.5);

		const paused = togglePause(running, durations, t0 + 5 * 60_000);
		assert.equal(paused.endsAt, null);
		assert.equal(formatClock(remainingMsAt(paused, t0 + 99 * 60_000)), '20:00');

		const resumed = togglePause(paused, durations, t0 + 60 * 60_000);
		assert.equal(resumed.endsAt, t0 + 80 * 60_000);
	});

	it('transitions focus -> shortBreak -> focus -> longBreak and credits elapsed minutes', () => {
		const t0 = 1_000_000;
		const f1 = startFocus(createIdleState(durations), 'task.md', durations, t0);
		const c1 = completePhase(f1, durations, t0 + 25 * 60_000);
		assert.equal(c1.finishedFocusMinutes, 25);
		assert.equal(c1.next.phase, 'shortBreak');
		assert.equal(c1.next.cycle, 1);

		const cBreak = completePhase(c1.next, durations, t0 + 30 * 60_000);
		assert.equal(cBreak.completedBreak, true);
		assert.equal(cBreak.next.phase, 'focus');
		assert.equal(cBreak.next.taskPath, 'task.md');

		const f2 = togglePause(cBreak.next, durations, t0 + 30 * 60_000);
		const c2 = completePhase(f2, durations, t0 + 55 * 60_000);
		assert.equal(c2.finishedFocusMinutes, 25);
		assert.equal(c2.next.phase, 'longBreak');
		assert.equal(c2.next.cycle, 0);
	});

	it('sanitizes invalid persisted timer JSON', () => {
		const safe = sanitizeTimerState({ phase: 'bogus', totalMs: -1 }, durations);
		assert.equal(safe.phase, 'idle');
		assert.equal(safe.totalMs, 25 * 60_000);
	});
});

describe('focus map', () => {
	it('aggregates estimate and spent by project and area within date range', () => {
		const items: ParaItem[] = [
			{
				kind: 'container',
				para: 'project',
				status: 'active',
				areaLink: 'Sağlık',
				path: '1 Projects/Run/Run.md',
				basename: 'Run',
				parent: '1 Projects/Run',
				mtime: 1000,
				issues: [],
			},
			{
				kind: 'container',
				para: 'project',
				status: 'active',
				areaLink: 'Ürün',
				path: '1 Projects/App/App.md',
				basename: 'App',
				parent: '1 Projects/App',
				mtime: 1000,
				issues: [],
			},
			{
				kind: 'task',
				status: 'done',
				projectLink: 'Run',
				scheduled: '2026-12-21',
				estimate: 60,
				spent: 50,
				pomodoros: 2,
				path: '1 Projects/Run/Tasks/T1.md',
				basename: 'T1',
				parent: '1 Projects/Run/Tasks',
				mtime: 1000,
				issues: [],
			},
			{
				kind: 'task',
				status: 'todo',
				projectLink: 'App',
				scheduled: '2026-11-05',
				estimate: 120,
				spent: 0,
				pomodoros: 0,
				path: '1 Projects/App/Tasks/T2.md',
				basename: 'T2',
				parent: '1 Projects/App/Tasks',
				mtime: 1000,
				issues: [],
			},
		];
		const snap = buildSnapshot(items, (link) =>
			link === 'Run'
				? '1 Projects/Run/Run.md'
				: link === 'App'
					? '1 Projects/App/App.md'
					: null,
		);

		assert.deepEqual(dateBoundsForRange('week', '2026-12-21'), {
			start: '2026-12-21',
			end: '2026-12-27',
		});

		const weekClusters = buildFocusClusters(snap, {
			range: 'week',
			groupBy: 'project',
			today: '2026-12-21',
		});
		assert.equal(weekClusters[0]?.title, 'Run');
		assert.equal(weekClusters[0]?.estimate, 60);
		assert.equal(weekClusters[0]?.spent, 50);
		assert.equal(weekClusters[1]?.estimate, 0);

		const allAreas = buildFocusClusters(snap, {
			range: 'all',
			groupBy: 'area',
			today: '2026-12-21',
		});
		assert.equal(allAreas[0]?.title, 'Ürün');
		assert.equal(allAreas[0]?.estimate, 120);

		const placed = layoutClusters(allAreas, 640, 420);
		assert.equal(placed.length, 2);
		for (const p of placed) {
			assert.ok(p.cx > 0 && p.cx < 640);
			assert.ok(p.cy > 0 && p.cy < 420);
			assert.ok(p.rings >= 3 && p.rings <= 6);
		}
	});
});

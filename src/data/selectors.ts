import type {
	AttachmentItem,
	ContainerItem,
	FolderSettings,
	ParaItem,
	ParaKind,
	PlacementFix,
	TaskItem,
} from '../types';
import { addDays, DAY_MS, weekDaysOf } from '../utils/dates';
import { computePlacementFix, isUnder } from './paths';

/**
 * Derived views over the index. Pure module: no Obsidian imports.
 */

export interface ParaSnapshot {
	byPath: ReadonlyMap<string, ParaItem>;
	containers: ContainerItem[];
	tasks: TaskItem[];
	/** Tasks grouped by resolved project path. */
	tasksByProject: ReadonlyMap<string, TaskItem[]>;
	/** Subtasks grouped by resolved parent task path. */
	subtasksByParent: ReadonlyMap<string, TaskItem[]>;
	/** Non-Markdown attachments (PDF, images, docs) inside PARA folders. */
	attachments: AttachmentItem[];
}

export interface SelectorContext {
	/** Today as `YYYY-MM-DD`. */
	today: string;
	/** Current time in ms, for staleness. */
	now: number;
	staleDays: number;
	wipLimit: number;
	folders: FolderSettings;
}

/** Resolves a link to a file path, or null. */
export type LinkResolver = (link: string, sourcePath: string) => string | null;

export function buildSnapshot(
	items: Iterable<ParaItem>,
	resolve: LinkResolver,
	rawAttachments: Iterable<AttachmentItem> = [],
): ParaSnapshot {
	const byPath = new Map<string, ParaItem>();
	const containers: ContainerItem[] = [];
	const tasks: TaskItem[] = [];
	const tasksByProject = new Map<string, TaskItem[]>();
	const subtasksByParent = new Map<string, TaskItem[]>();
	const attachments = [...rawAttachments].sort((a, b) => b.mtime - a.mtime);

	for (const raw of items) {
		if (raw.kind === 'task') {
			const projectPath = raw.projectLink
				? (resolve(raw.projectLink, raw.path) ?? undefined)
				: undefined;
			const areaPath = raw.areaLink
				? (resolve(raw.areaLink, raw.path) ?? undefined)
				: undefined;
			const parentPath = raw.parentLink
				? (resolve(raw.parentLink, raw.path) ?? undefined)
				: undefined;
			const task: TaskItem = { ...raw, projectPath, areaPath, parentPath };
			tasks.push(task);
			byPath.set(task.path, task);
			if (projectPath) {
				const list = tasksByProject.get(projectPath) ?? [];
				list.push(task);
				tasksByProject.set(projectPath, list);
			}
			if (parentPath) {
				const subs = subtasksByParent.get(parentPath) ?? [];
				subs.push(task);
				subtasksByParent.set(parentPath, subs);
			}
		} else {
			const areaPath = raw.areaLink
				? (resolve(raw.areaLink, raw.path) ?? undefined)
				: undefined;
			const container: ContainerItem = { ...raw, areaPath };
			containers.push(container);
			byPath.set(container.path, container);
		}
	}
	return { byPath, containers, tasks, tasksByProject, subtasksByParent, attachments };
}

/** Non-Markdown attachments inside a specific folder (or its subfolders). */
export function attachmentsInFolder(
	snap: ParaSnapshot,
	folderPath: string,
): AttachmentItem[] {
	if (!folderPath) return [];
	return snap.attachments.filter((a) => isUnder(a.parent, folderPath));
}

/** Non-Markdown attachments under a specific PARA bucket. */
export function attachmentsInPara(
	snap: ParaSnapshot,
	para: ParaKind,
): AttachmentItem[] {
	return snap.attachments.filter((a) => a.para === para);
}

/**
 * Non-Markdown attachments belonging to an Area:
 * - inside `2 Areas/<AreaName>/...`
 * - inside `3 Resources/<AreaName>/...`
 * - inside any linked Project folder of that Area.
 */
export function attachmentsInArea(
	snap: ParaSnapshot,
	areaName: string,
	linkedProjectFolders: readonly string[],
): AttachmentItem[] {
	const needle = areaName.trim().toLowerCase();
	return snap.attachments.filter((a) => {
		if (
			(a.para === 'area' || a.para === 'resource') &&
			a.subpath &&
			a.subpath.split('/')[0]?.toLowerCase() === needle
		) {
			return true;
		}
		return linkedProjectFolders.some((f) => isUnder(a.parent, f));
	});
}

// ---------------------------------------------------------------------------
// Projects

export function isOpenTask(task: TaskItem): boolean {
	return task.status === 'todo' || task.status === 'doing';
}

export function isClosedProject(project: ContainerItem): boolean {
	return (
		project.para === 'archive' ||
		project.status === 'done' ||
		project.status === 'dropped'
	);
}

export function projectOf(
	snap: ParaSnapshot,
	task: TaskItem,
): ContainerItem | undefined {
	const item = task.projectPath ? snap.byPath.get(task.projectPath) : undefined;
	return item?.kind === 'container' ? item : undefined;
}

/** A task is hidden when it is dropped or its project is closed. */
export function isVisibleTask(snap: ParaSnapshot, task: TaskItem): boolean {
	if (task.status === 'dropped') return false;
	const project = projectOf(snap, task);
	return !project || !isClosedProject(project);
}

export function projects(snap: ParaSnapshot): ContainerItem[] {
	return snap.containers.filter((c) => c.para === 'project');
}

export function activeProjects(snap: ParaSnapshot): ContainerItem[] {
	return projects(snap).filter((p) => p.status === 'active');
}

export function tasksOf(snap: ParaSnapshot, projectPath: string): TaskItem[] {
	return snap.tasksByProject.get(projectPath) ?? [];
}

export function subtasksOf(snap: ParaSnapshot, parentTaskPath: string): TaskItem[] {
	return snap.subtasksByParent.get(parentTaskPath) ?? [];
}

export function subtaskProgress(snap: ParaSnapshot, parentTaskPath: string): Progress {
	const counted = subtasksOf(snap, parentTaskPath).filter((t) => t.status !== 'dropped');
	const done = counted.filter((t) => t.status === 'done').length;
	const total = counted.length;
	return { done, total, ratio: total === 0 ? 0 : done / total };
}

export interface Progress {
	done: number;
	total: number;
	ratio: number;
}

export function projectProgress(snap: ParaSnapshot, projectPath: string): Progress {
	const counted = tasksOf(snap, projectPath).filter((t) => t.status !== 'dropped');
	const done = counted.filter((t) => t.status === 'done').length;
	const total = counted.length;
	return { done, total, ratio: total === 0 ? 0 : done / total };
}

/** Orders open tasks: doing first, then scheduled date, priority, creation. */
export function compareTasks(a: TaskItem, b: TaskItem): number {
	if (a.status !== b.status) {
		if (a.status === 'doing') return -1;
		if (b.status === 'doing') return 1;
	}
	const sa = a.scheduled ?? '9999-99-99';
	const sb = b.scheduled ?? '9999-99-99';
	if (sa !== sb) return sa < sb ? -1 : 1;
	const ta = a.time ?? '99:99';
	const tb = b.time ?? '99:99';
	if (ta !== tb) return ta < tb ? -1 : 1;
	const pa = a.priority ?? 2;
	const pb = b.priority ?? 2;
	if (pa !== pb) return pa - pb;
	const ca = a.created ?? '9999-99-99';
	const cb = b.created ?? '9999-99-99';
	if (ca !== cb) return ca < cb ? -1 : 1;
	return a.basename.localeCompare(b.basename);
}

export function openTasksOf(snap: ParaSnapshot, projectPath: string): TaskItem[] {
	return tasksOf(snap, projectPath).filter(isOpenTask).sort(compareTasks);
}

export function nextTask(snap: ParaSnapshot, projectPath: string): TaskItem | undefined {
	return openTasksOf(snap, projectPath)[0];
}

/** Active projects with no open task: the panel's "stuck" warning. */
export function stuckProjects(snap: ParaSnapshot): ContainerItem[] {
	return activeProjects(snap).filter((p) => openTasksOf(snap, p.path).length === 0);
}

/** Last change of the project note or any of its tasks. */
export function lastTouched(snap: ParaSnapshot, project: ContainerItem): number {
	return tasksOf(snap, project.path).reduce(
		(max, t) => Math.max(max, t.mtime),
		project.mtime,
	);
}

export function staleProjects(
	snap: ParaSnapshot,
	ctx: Pick<SelectorContext, 'now' | 'staleDays'>,
): ContainerItem[] {
	const limit = ctx.staleDays * DAY_MS;
	return activeProjects(snap).filter((p) => ctx.now - lastTouched(snap, p) > limit);
}

export interface WipState {
	active: number;
	limit: number;
	over: boolean;
}

export function wipState(snap: ParaSnapshot, ctx: Pick<SelectorContext, 'wipLimit'>): WipState {
	const active = activeProjects(snap).length;
	return { active, limit: ctx.wipLimit, over: active > ctx.wipLimit };
}

// ---------------------------------------------------------------------------
// Today

/** Open, visible tasks planned for `day`, plus anything in progress. */
export function tasksForDay(snap: ParaSnapshot, day: string, today: string): TaskItem[] {
	return snap.tasks
		.filter((t) => isVisibleTask(snap, t) && isOpenTask(t))
		.filter((t) => t.scheduled === day || (day === today && t.status === 'doing' && !t.scheduled))
		.sort(compareTasks);
}

export function completedOnDay(snap: ParaSnapshot, day: string): TaskItem[] {
	return snap.tasks.filter((t) => t.status === 'done' && t.completed === day);
}

/** Open, visible tasks whose scheduled day or due date has passed. */
export function overdueTasks(snap: ParaSnapshot, today: string): TaskItem[] {
	return snap.tasks
		.filter((t) => isVisibleTask(snap, t) && isOpenTask(t))
		.filter(
			(t) =>
				(t.scheduled !== undefined && t.scheduled < today) ||
				(t.due !== undefined && t.due < today),
		)
		.sort(compareTasks);
}

// ---------------------------------------------------------------------------
// Inbox

export function inboxNotes(snap: ParaSnapshot): ContainerItem[] {
	return snap.containers
		.filter((c) => c.para === 'inbox')
		.sort((a, b) => (a.created ?? '').localeCompare(b.created ?? '') || a.mtime - b.mtime);
}

/**
 * True when a task intentionally stands outside any project — either linked
 * directly to an Area or given a concrete `scheduled`/`due` date.
 */
export function isStandaloneTask(task: TaskItem): boolean {
	return (
		!task.projectPath &&
		(Boolean(task.areaLink?.trim()) ||
			Boolean(task.parentPath) ||
			Boolean(task.scheduled) ||
			Boolean(task.due) ||
			Boolean(task.repeat))
	);
}

/**
 * Open tasks that still need a decision in Inbox: no project, no area,
 * and no scheduled/due date.
 */
export function unassignedTasks(snap: ParaSnapshot): TaskItem[] {
	return snap.tasks
		.filter((t) => isOpenTask(t) && !t.projectPath && !isStandaloneTask(t))
		.sort(compareTasks);
}

export function inboxCount(snap: ParaSnapshot): number {
	return (
		inboxNotes(snap).length +
		unassignedTasks(snap).length +
		attachmentsInPara(snap, 'inbox').length
	);
}

/** Total resources count including both Markdown notes and non-Markdown files. */
export function resourcesCount(snap: ParaSnapshot): number {
	return (
		snap.containers.filter((c) => c.para === 'resource').length +
		attachmentsInPara(snap, 'resource').length
	);
}

/** Total archive count including both Markdown notes and non-Markdown files. */
export function archiveCount(snap: ParaSnapshot): number {
	return (
		snap.containers.filter((c) => c.para === 'archive').length +
		attachmentsInPara(snap, 'archive').length
	);
}

// ---------------------------------------------------------------------------
// Health

export interface PlacementIssue {
	item: ParaItem;
	fix: PlacementFix;
}

export function placementIssues(snap: ParaSnapshot, folders: FolderSettings): PlacementIssue[] {
	const out: PlacementIssue[] = [];
	for (const item of snap.byPath.values()) {
		const fix = computePlacementFix(item, snap.byPath, folders);
		if (fix) out.push({ item, fix });
	}
	return out;
}

export function itemsWithSchemaIssues(snap: ParaSnapshot): ParaItem[] {
	return [...snap.byPath.values()].filter((i) => i.issues.length > 0);
}

/** Active projects that are marked done but not archived, and similar. */
export function closedButNotArchived(snap: ParaSnapshot): ContainerItem[] {
	return projects(snap).filter((p) => p.status === 'done' || p.status === 'dropped');
}

// ---------------------------------------------------------------------------
// Areas & linked resources (U1 / U4)

export function areas(snap: ParaSnapshot): ContainerItem[] {
	return snap.containers
		.filter((c) => c.para === 'area')
		.sort((a, b) => a.basename.localeCompare(b.basename));
}

export function areaMatches(
	item: ContainerItem,
	area: { path?: string; name: string },
): boolean {
	if (area.path && item.areaPath === area.path) return true;
	const target = area.name.trim().toLowerCase();
	if (!target) return false;
	return (item.areaLink ?? '').trim().toLowerCase() === target;
}

/** Area names referenced by projects/resources that don't yet have an `area` note. */
export function implicitAreaNames(snap: ParaSnapshot): string[] {
	const known = new Set(areas(snap).map((a) => a.basename.toLowerCase()));
	const implicit = new Set<string>();
	for (const c of snap.containers) {
		if (c.para === 'archive') continue;
		const name = c.areaLink?.trim();
		if (name && !known.has(name.toLowerCase())) {
			implicit.add(name);
		}
	}
	return [...implicit].sort((a, b) => a.localeCompare(b));
}

export function projectsInArea(
	snap: ParaSnapshot,
	area: { path?: string; name: string },
	includeArchived = false,
): ContainerItem[] {
	return snap.containers
		.filter((c) => (includeArchived ? c.para === 'project' || c.para === 'archive' : c.para === 'project'))
		.filter((c) => areaMatches(c, area))
		.sort((a, b) => a.basename.localeCompare(b.basename));
}

export function resourcesInArea(
	snap: ParaSnapshot,
	area: { path?: string; name: string },
): ContainerItem[] {
	return snap.containers
		.filter((c) => c.para === 'resource')
		.filter((c) => areaMatches(c, area))
		.sort((a, b) => b.mtime - a.mtime);
}

/** Total focus minutes spent across tasks in the given project paths. */
export function spentInProjects(
	snap: ParaSnapshot,
	projectPaths: string[],
	bounds?: { start: string; end: string } | null,
): number {
	let total = 0;
	for (const pPath of projectPaths) {
		for (const t of tasksOf(snap, pPath)) {
			if (t.spent <= 0) continue;
			if (!bounds) {
				total += t.spent;
				continue;
			}
			const ref = t.completed ?? t.scheduled;
			if (ref && ref >= bounds.start && ref <= bounds.end) {
				total += t.spent;
			} else if (!ref) {
				const modDate = new Date(t.mtime);
				const mod = `${modDate.getFullYear()}-${String(modDate.getMonth() + 1).padStart(2, '0')}-${String(modDate.getDate()).padStart(2, '0')}`;
				if (mod >= bounds.start && mod <= bounds.end) {
					total += t.spent;
				}
			}
		}
	}
	return total;
}

/** Computes total open task count across a list of projects. */
export function openTaskCountInProjects(
	snap: ParaSnapshot,
	projectPaths: string[],
): number {
	let total = 0;
	for (const pPath of projectPaths) {
		total += openTasksOf(snap, pPath).length;
	}
	return total;
}

/** All distinct area names (real notes first, then implicit names). */
export function allAreaNames(snap: ParaSnapshot): string[] {
	const real = areas(snap).map((a) => a.basename);
	const impl = implicitAreaNames(snap);
	return [...real, ...impl];
}

// ---------------------------------------------------------------------------
// Dot Widgets metrics (streak & weekly activity)

export interface DayActivity {
	iso: string;
	shortLabel: string;
	initial: string;
	planned: number;
	done: number;
}

/**
 * Consecutive days with at least one completed task ending at `today`
 * (or at yesterday when today still has zero completed tasks).
 */
export function completedStreak(snap: ParaSnapshot, today: string): number {
	const activeDays = new Set<string>();
	for (const t of snap.tasks) {
		if (t.status === 'done' && t.completed) {
			activeDays.add(t.completed);
		}
	}
	if (activeDays.size === 0) return 0;
	let cursor = activeDays.has(today) ? today : addDays(today, -1);
	let streak = 0;
	while (activeDays.has(cursor)) {
		streak++;
		cursor = addDays(cursor, -1);
	}
	return streak;
}

/** Mon–Sun activity summary for the week containing `anchorDay`. */
export function weeklyActivity(
	snap: ParaSnapshot,
	anchorDay: string,
	today: string,
): DayActivity[] {
	return weekDaysOf(anchorDay).map((d) => ({
		iso: d.iso,
		shortLabel: d.shortLabel,
		initial: d.shortLabel.slice(0, 1).toUpperCase(),
		planned: tasksForDay(snap, d.iso, today).length,
		done: completedOnDay(snap, d.iso).length,
	}));
}

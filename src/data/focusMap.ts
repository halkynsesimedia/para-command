import {
	activeProjects,
	compareTasks,
	isOpenTask,
	projects,
	tasksOf,
	type ParaSnapshot,
} from './selectors';
import type { ContainerItem, TaskItem } from '../types';
import { toISODate, weekDaysOf } from '../utils/dates';

export type FocusRange = 'week' | 'month' | 'all';
export type FocusGroupBy = 'project' | 'area';

export interface FocusCluster {
	id: string;
	title: string;
	subtitle: string;
	groupBy: FocusGroupBy;
	estimate: number;
	spent: number;
	pomodoros: number;
	openCount: number;
	doneCount: number;
	/** Actual / planned ratio (0 when estimate is 0). */
	ratio: number;
	/** Primary weight used to scale ring diameter (minutes). */
	weight: number;
	tasks: TaskItem[];
	nextTask?: TaskItem;
	projectPaths: string[];
	primaryProjectPath?: string;
}

export interface PositionedCluster {
	cluster: FocusCluster;
	cx: number;
	cy: number;
	rx: number;
	ry: number;
	rings: number;
	/** 0..1 intensity derived from spent time relative to the largest cluster. */
	intensity: number;
}

export function dateBoundsForRange(
	range: FocusRange,
	today: string,
): { start: string; end: string } | null {
	if (range === 'all') return null;
	if (range === 'week') {
		const days = weekDaysOf(today);
		return {
			start: days[0]?.iso ?? today,
			end: days[6]?.iso ?? today,
		};
	}
	const [y = 2026, m = 1] = today.split('-').map(Number);
	const first = new Date(y, m - 1, 1);
	const last = new Date(y, m, 0);
	return { start: toISODate(first), end: toISODate(last) };
}

function taskMatchesRange(
	task: TaskItem,
	bounds: { start: string; end: string } | null,
): boolean {
	if (!bounds) return true;
	const dates = [task.scheduled, task.completed, task.due].filter(
		(d): d is string => d !== undefined,
	);
	if (dates.length > 0) {
		return dates.some((d) => d >= bounds.start && d <= bounds.end);
	}
	if (task.spent > 0 || task.status === 'doing') {
		const mod = toISODate(new Date(task.mtime));
		return mod >= bounds.start && mod <= bounds.end;
	}
	return false;
}

/**
 * Aggregates project or area clusters for the topographic Focus Map.
 * Pure module: no Obsidian imports.
 */
export function buildFocusClusters(
	snap: ParaSnapshot,
	options: { range: FocusRange; groupBy: FocusGroupBy; today: string },
): FocusCluster[] {
	const bounds = dateBoundsForRange(options.range, options.today);
	const pool = activeProjects(snap);
	const targetProjects =
		pool.length > 0
			? pool
			: projects(snap).filter((p) => p.status === 'waiting');

	if (options.groupBy === 'project') {
		return targetProjects
			.map((p) => makeClusterFromProjects(`proj:${p.path}`, p.basename, p.areaLink ?? 'Proje', 'project', [p], snap, bounds))
			.sort((a, b) => b.weight - a.weight || a.title.localeCompare(b.title));
	}

	const grouped = new Map<string, ContainerItem[]>();
	for (const p of targetProjects) {
		const key = p.areaLink?.trim() || 'Alansız';
		const list = grouped.get(key) ?? [];
		list.push(p);
		grouped.set(key, list);
	}

	return [...grouped.entries()]
		.map(([areaName, projList]) =>
			makeClusterFromProjects(
				`area:${areaName}`,
				areaName,
				`${projList.length} proje`,
				'area',
				projList,
				snap,
				bounds,
			),
		)
		.sort((a, b) => b.weight - a.weight || a.title.localeCompare(b.title));
}

function makeClusterFromProjects(
	id: string,
	title: string,
	subtitle: string,
	groupBy: FocusGroupBy,
	projList: ContainerItem[],
	snap: ParaSnapshot,
	bounds: { start: string; end: string } | null,
): FocusCluster {
	const tasks: TaskItem[] = [];
	for (const proj of projList) {
		for (const t of tasksOf(snap, proj.path)) {
			if (t.status !== 'dropped' && taskMatchesRange(t, bounds)) {
				tasks.push(t);
			}
		}
	}

	const estimate = tasks.reduce((sum, t) => sum + (t.estimate ?? 0), 0);
	const spent = tasks.reduce((sum, t) => sum + t.spent, 0);
	const pomodoros = tasks.reduce((sum, t) => sum + t.pomodoros, 0);
	const openTasks = tasks.filter(isOpenTask).sort(compareTasks);
	const doneCount = tasks.filter((t) => t.status === 'done').length;

	return {
		id,
		title,
		subtitle,
		groupBy,
		estimate,
		spent,
		pomodoros,
		openCount: openTasks.length,
		doneCount,
		ratio: estimate > 0 ? spent / estimate : 0,
		weight: Math.max(estimate, spent),
		tasks: tasks.sort(compareTasks),
		nextTask: openTasks[0],
		projectPaths: projList.map((p) => p.path),
		primaryProjectPath: projList[0]?.path,
	};
}

/**
 * Places clusters deterministically inside a `width x height` SVG canvas.
 * Radii scale with `weight` (planned/actual minutes); ring count and
 * brightness scale with `spent`.
 */
export function layoutClusters(
	clusters: FocusCluster[],
	width = 640,
	height = 420,
): PositionedCluster[] {
	if (clusters.length === 0) return [];
	const maxWeight = Math.max(30, ...clusters.map((c) => c.weight));
	const maxSpent = Math.max(25, ...clusters.map((c) => c.spent));

	const count = clusters.length;
	const cols = count === 1 ? 1 : count <= 4 ? 2 : 3;
	const rows = Math.ceil(count / cols);
	const cellW = width / cols;
	const cellH = height / rows;

	const maxRx = Math.min(cellW * 0.42, 118);
	const minRx = Math.min(maxRx * 0.56, 46);

	return clusters.map((cluster, index) => {
		const col = index % cols;
		const row = Math.floor(index / cols);
		const jitterX = count > 2 ? ((index % 2 === 0 ? -1 : 1) * Math.min(12, cellW * 0.05)) : 0;
		const jitterY = count > 2 ? (((index * 3) % 2 === 0 ? -1 : 1) * Math.min(10, cellH * 0.05)) : 0;

		const cx = col * cellW + cellW / 2 + jitterX;
		const cy = row * cellH + cellH / 2 + jitterY;

		const scale = Math.sqrt(Math.max(0.08, cluster.weight / maxWeight));
		const rx = minRx + (maxRx - minRx) * scale;
		const ry = rx * (0.76 + (index % 3) * 0.05);
		const rings = Math.max(3, Math.min(6, Math.round(3 + (cluster.weight / maxWeight) * 3)));
		const intensity = Math.min(1, cluster.spent / maxSpent);

		return { cluster, cx, cy, rx, ry, rings, intensity };
	});
}

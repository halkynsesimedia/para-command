import {
	inboxCount,
	overdueTasks,
	stuckProjects,
	tasksForDay,
	wipState,
	type ParaSnapshot,
} from '../data/selectors';
import type { ParaSettings } from '../settings/settings';
import { todayISO } from '../utils/dates';

export type ParaPrimaryTab =
	| 'today'
	| 'inbox'
	| 'projects'
	| 'areas'
	| 'resources'
	| 'archive';

export type ParaToolTab = 'focus' | 'planner' | 'timer';

export type DashboardTab = ParaPrimaryTab | ParaToolTab;

export interface DashboardNavItem {
	id: DashboardTab;
	label: string;
	heading: string;
	icon: string;
	shortcut: string;
}

/** Primary sidepanel navigation: strictly Today + Tiago Forte's PARA. */
export const PRIMARY_NAV: DashboardNavItem[] = [
	{
		id: 'today',
		label: 'Bugün',
		heading: 'BUGÜN',
		icon: 'sun',
		shortcut: '1',
	},
	{
		id: 'inbox',
		label: 'Inbox',
		heading: 'INBOX',
		icon: 'inbox',
		shortcut: '2',
	},
	{
		id: 'projects',
		label: 'Projects',
		heading: 'PROJECTS',
		icon: 'folder-kanban',
		shortcut: '3',
	},
	{
		id: 'areas',
		label: 'Areas',
		heading: 'AREAS',
		icon: 'layers',
		shortcut: '4',
	},
	{
		id: 'resources',
		label: 'Resources',
		heading: 'RESOURCES',
		icon: 'book-open',
		shortcut: '5',
	},
	{
		id: 'archive',
		label: 'Archive',
		heading: 'ARCHIVE',
		icon: 'archive',
		shortcut: '6',
	},
];

/** Non-PARA utilities kept tucked inside the collapsible "Araçlar" submenu. */
export const TOOL_NAV: DashboardNavItem[] = [
	{
		id: 'focus',
		label: 'Odak haritası',
		heading: 'ODAK',
		icon: 'orbit',
		shortcut: '',
	},
	{
		id: 'planner',
		label: 'Planlayıcı',
		heading: 'PLANLAYICI',
		icon: 'calendar-range',
		shortcut: '',
	},
	{
		id: 'timer',
		label: 'Odak sayacı',
		heading: 'SAYAÇ',
		icon: 'timer',
		shortcut: '',
	},
];

export const DASHBOARD_NAV: DashboardNavItem[] = [...PRIMARY_NAV, ...TOOL_NAV];

export interface NavBadge {
	text: string;
	accent: boolean;
}

export function getNavBadge(
	tab: DashboardTab,
	snap: ParaSnapshot,
	settings: ParaSettings,
	today: string = todayISO(),
): NavBadge | null {
	switch (tab) {
		case 'today': {
			const overdue = overdueTasks(snap, today).length;
			if (overdue === 0) return null;
			return { text: String(overdue), accent: true };
		}
		case 'inbox': {
			const count = inboxCount(snap);
			if (count === 0) return null;
			return { text: String(count), accent: count > 10 };
		}
		case 'projects': {
			const wip = wipState(snap, { wipLimit: settings.wipLimit });
			const stuck = stuckProjects(snap).length;
			if (wip.active === 0) return null;
			return { text: String(wip.active), accent: wip.over || stuck > 0 };
		}
		case 'areas': {
			const count = snap.containers.filter((c) => c.para === 'area').length;
			return count > 0 ? { text: String(count), accent: false } : null;
		}
		case 'resources': {
			const count = snap.containers.filter((c) => c.para === 'resource').length;
			return count > 0 ? { text: String(count), accent: false } : null;
		}
		case 'archive': {
			const count = snap.containers.filter((c) => c.para === 'archive').length;
			return count > 0 ? { text: String(count), accent: false } : null;
		}
		case 'planner': {
			const count = tasksForDay(snap, today, today).length;
			return count > 0 ? { text: String(count), accent: false } : null;
		}
		case 'focus':
		case 'timer':
			return null;
	}
}

export function isDashboardTab(value: unknown): value is DashboardTab {
	return DASHBOARD_NAV.some((item) => item.id === value);
}

/** Stable ring dot color for pinned projects. */
const PROJECT_DOT_COLORS = [
	'#eab308',
	'#22c55e',
	'#6366f1',
	'#f97316',
	'#06b6d4',
	'#ec4899',
	'#a855f7',
] as const;

export function projectDotColor(name: string, isStuck = false): string {
	if (isStuck) return '#ff3b30';
	let hash = 0;
	for (let i = 0; i < name.length; i++) {
		hash = (hash * 31 + name.charCodeAt(i)) | 0;
	}
	return PROJECT_DOT_COLORS[Math.abs(hash) % PROJECT_DOT_COLORS.length] ?? '#ff3b30';
}

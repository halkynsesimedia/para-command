import type { FolderSettings } from '../types';

export type PomodoroPresetId = 'classic' | 'deep' | 'short' | 'custom';

/** Durations of one focus cycle, in minutes. */
export interface PomodoroDurations {
	focus: number;
	shortBreak: number;
	longBreak: number;
	/** Focus sessions before a long break. */
	sessionsBeforeLong: number;
}

export interface PomodoroPreset {
	id: Exclude<PomodoroPresetId, 'custom'>;
	label: string;
	durations: PomodoroDurations;
}

export const POMODORO_PRESETS: PomodoroPreset[] = [
	{
		id: 'classic',
		label: 'Klasik (25 / 5 / 15)',
		durations: { focus: 25, shortBreak: 5, longBreak: 15, sessionsBeforeLong: 4 },
	},
	{
		id: 'deep',
		label: 'Derin (50 / 10 / 30)',
		durations: { focus: 50, shortBreak: 10, longBreak: 30, sessionsBeforeLong: 4 },
	},
	{
		id: 'short',
		label: 'Kısa (15 / 3 / 10)',
		durations: { focus: 15, shortBreak: 3, longBreak: 10, sessionsBeforeLong: 4 },
	},
];

export interface ParaSettings {
	folders: FolderSettings;
	/** Open the dashboard when Obsidian starts. */
	openOnStartup: boolean;
	/** Seamlessly integrate PARA rail into Obsidian's main UI chrome. */
	integrateUI: boolean;
	/** Replace empty "New tab" screens with the PARA dashboard. */
	replaceNewTab: boolean;
	/** Maximum number of active projects before a warning. */
	wipLimit: number;
	/** Days without any change before an active project counts as stale. */
	staleDays: number;
	/** Day of week for weekly review reminder (0 = Sunday, 1 = Monday, ..., 6 = Saturday). */
	reviewDay: number;
	/** Daily planned minutes threshold before Planner shows a gentle overload warning. */
	dailyCapacityMinutes: number;
	/** Show animated Canvas dot-matrix widgets on the Today screen. */
	showDotWidgets: boolean;
	pomodoro: {
		preset: PomodoroPresetId;
		custom: PomodoroDurations;
	};
}

export const DEFAULT_SETTINGS: ParaSettings = {
	folders: {
		inbox: '0 Inbox',
		projects: '1 Projects',
		areas: '2 Areas',
		resources: '3 Resources',
		archive: '4 Archive',
		tasks: 'Tasks',
	},
	openOnStartup: true,
	integrateUI: true,
	replaceNewTab: true,
	wipLimit: 7,
	staleDays: 14,
	reviewDay: 0,
	dailyCapacityMinutes: 360,
	showDotWidgets: true,
	pomodoro: {
		preset: 'classic',
		custom: { focus: 25, shortBreak: 5, longBreak: 15, sessionsBeforeLong: 4 },
	},
};

/** Merges saved data over the defaults, keeping nested defaults. */
export function mergeSettings(saved: unknown): ParaSettings {
	const data = isRecord(saved) ? saved : {};
	const pomodoro = isRecord(data.pomodoro) ? data.pomodoro : {};
	return {
		...DEFAULT_SETTINGS,
		...pick(data, [
			'openOnStartup',
			'integrateUI',
			'replaceNewTab',
			'wipLimit',
			'staleDays',
			'reviewDay',
			'dailyCapacityMinutes',
			'showDotWidgets',
		]),
		folders: {
			...DEFAULT_SETTINGS.folders,
			...(isRecord(data.folders) ? data.folders : {}),
		},
		pomodoro: {
			preset: isPresetId(pomodoro.preset)
				? pomodoro.preset
				: DEFAULT_SETTINGS.pomodoro.preset,
			custom: {
				...DEFAULT_SETTINGS.pomodoro.custom,
				...(isRecord(pomodoro.custom) ? pomodoro.custom : {}),
			},
		},
	};
}

/** Durations of the selected preset, or the custom values. */
export function resolvePomodoro(settings: ParaSettings): PomodoroDurations {
	const { preset, custom } = settings.pomodoro;
	if (preset === 'custom') return custom;
	return (
		POMODORO_PRESETS.find((p) => p.id === preset)?.durations ??
		DEFAULT_SETTINGS.pomodoro.custom
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPresetId(value: unknown): value is PomodoroPresetId {
	return (
		value === 'classic' ||
		value === 'deep' ||
		value === 'short' ||
		value === 'custom'
	);
}

function pick(
	source: Record<string, unknown>,
	keys: (keyof ParaSettings)[],
): Partial<ParaSettings> {
	const out: Record<string, unknown> = {};
	for (const key of keys) {
		const value = source[key];
		if (value !== undefined && typeof value === typeof DEFAULT_SETTINGS[key]) {
			out[key] = value;
		}
	}
	return out;
}

import type { PomodoroDurations } from '../settings/settings';

export type TimerPhase = 'idle' | 'focus' | 'shortBreak' | 'longBreak';

export interface TimerState {
	phase: TimerPhase;
	taskPath: string | null;
	/** Epoch ms when the current phase finishes; null when idle or paused. */
	endsAt: number | null;
	/** Remaining ms when paused (or before starting a phase). */
	remainingMs: number;
	/** Total ms of the current phase, used for the ring progress. */
	totalMs: number;
	/** Completed focus sessions in the current long-break cycle. */
	cycle: number;
}

export interface PhaseCompletion {
	next: TimerState;
	/** Minutes to credit to the active task if a focus session ended. */
	finishedFocusMinutes: number | null;
	/** True when a break phase ended. */
	completedBreak: boolean;
}

const MINUTE_MS = 60 * 1000;

export function createIdleState(
	durations: PomodoroDurations,
	taskPath: string | null = null,
): TimerState {
	const totalMs = Math.max(1, durations.focus) * MINUTE_MS;
	return {
		phase: 'idle',
		taskPath,
		endsAt: null,
		remainingMs: totalMs,
		totalMs,
		cycle: 0,
	};
}

/** Validates untrusted JSON loaded from localStorage. */
export function sanitizeTimerState(
	raw: unknown,
	durations: PomodoroDurations,
): TimerState {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		return createIdleState(durations);
	}
	const obj = raw as Record<string, unknown>;
	const phase = isPhase(obj.phase) ? obj.phase : 'idle';
	const totalMs =
		typeof obj.totalMs === 'number' && Number.isFinite(obj.totalMs) && obj.totalMs > 0
			? obj.totalMs
			: phaseDurationMs(phase === 'idle' ? 'focus' : phase, durations);
	const remainingMs =
		typeof obj.remainingMs === 'number' && Number.isFinite(obj.remainingMs) && obj.remainingMs >= 0
			? Math.min(obj.remainingMs, totalMs)
			: totalMs;
	const endsAt =
		typeof obj.endsAt === 'number' && Number.isFinite(obj.endsAt)
			? obj.endsAt
			: null;
	const taskPath = typeof obj.taskPath === 'string' ? obj.taskPath : null;
	const cycle =
		typeof obj.cycle === 'number' && Number.isInteger(obj.cycle) && obj.cycle >= 0
			? obj.cycle
			: 0;

	return { phase, taskPath, endsAt, remainingMs, totalMs, cycle };
}

export function phaseDurationMs(
	phase: Exclude<TimerPhase, 'idle'>,
	durations: PomodoroDurations,
): number {
	const minutes =
		phase === 'focus'
			? durations.focus
			: phase === 'shortBreak'
				? durations.shortBreak
				: durations.longBreak;
	return Math.max(1, minutes) * MINUTE_MS;
}

export function startFocus(
	state: TimerState,
	taskPath: string | null,
	durations: PomodoroDurations,
	now: number,
): TimerState {
	// If already focusing on the same task and paused, just resume.
	if (
		state.phase === 'focus' &&
		state.taskPath === taskPath &&
		state.endsAt === null &&
		state.remainingMs > 0
	) {
		return { ...state, endsAt: now + state.remainingMs };
	}
	const totalMs = phaseDurationMs('focus', durations);
	return {
		...state,
		phase: 'focus',
		taskPath,
		totalMs,
		remainingMs: totalMs,
		endsAt: now + totalMs,
	};
}

export function selectTask(
	state: TimerState,
	taskPath: string | null,
): TimerState {
	return { ...state, taskPath };
}

export function togglePause(
	state: TimerState,
	durations: PomodoroDurations,
	now: number,
): TimerState {
	if (state.phase === 'idle') {
		return startFocus(state, state.taskPath, durations, now);
	}
	if (state.endsAt !== null) {
		const remainingMs = Math.max(0, state.endsAt - now);
		return { ...state, endsAt: null, remainingMs };
	}
	const resumeMs = state.remainingMs > 0 ? state.remainingMs : state.totalMs;
	return { ...state, endsAt: now + resumeMs, remainingMs: resumeMs };
}

export function resetTimer(
	state: TimerState,
	durations: PomodoroDurations,
): TimerState {
	const targetPhase = state.phase === 'idle' ? 'focus' : state.phase;
	const totalMs = phaseDurationMs(targetPhase, durations);
	return {
		...state,
		endsAt: null,
		totalMs,
		remainingMs: totalMs,
	};
}

export function stopToIdle(
	state: TimerState,
	durations: PomodoroDurations,
): TimerState {
	return createIdleState(durations, state.taskPath);
}

/** Updates idle timer duration when the user switches Pomodoro preset. */
export function applyDurationsIfIdle(
	state: TimerState,
	durations: PomodoroDurations,
): TimerState {
	if (state.phase !== 'idle') return state;
	const totalMs = phaseDurationMs('focus', durations);
	return { ...state, totalMs, remainingMs: totalMs, endsAt: null };
}

export function remainingMsAt(state: TimerState, now: number): number {
	if (state.endsAt === null) return Math.max(0, state.remainingMs);
	return Math.max(0, state.endsAt - now);
}

export function elapsedMsAt(state: TimerState, now: number): number {
	if (state.phase === 'idle') return 0;
	return Math.max(0, state.totalMs - remainingMsAt(state, now));
}

/** Returns remaining fraction (1 -> 0) for the 48-tick ring. */
export function remainingRatioAt(state: TimerState, now: number): number {
	if (state.totalMs <= 0) return 0;
	return Math.min(1, Math.max(0, remainingMsAt(state, now) / state.totalMs));
}

export function isDue(state: TimerState, now: number): boolean {
	return state.phase !== 'idle' && state.endsAt !== null && now >= state.endsAt;
}

/**
 * Transitions out of the current focus or break phase.
 * Focus -> short/long break (paused, ready to start).
 * Break -> focus (paused, keeping the same task loaded).
 */
export function completePhase(
	state: TimerState,
	durations: PomodoroDurations,
	now: number,
): PhaseCompletion {
	if (state.phase === 'focus') {
		const elapsed = elapsedMsAt(state, now);
		const finishedFocusMinutes =
			elapsed >= 30_000 ? Math.max(1, Math.round(elapsed / MINUTE_MS)) : 0;
		const nextCycle = state.cycle + 1;
		const isLong = nextCycle >= Math.max(1, durations.sessionsBeforeLong);
		const nextPhase: TimerPhase = isLong ? 'longBreak' : 'shortBreak';
		const totalMs = phaseDurationMs(nextPhase, durations);
		return {
			finishedFocusMinutes: finishedFocusMinutes > 0 ? finishedFocusMinutes : null,
			completedBreak: false,
			next: {
				phase: nextPhase,
				taskPath: state.taskPath,
				endsAt: null,
				remainingMs: totalMs,
				totalMs,
				cycle: isLong ? 0 : nextCycle,
			},
		};
	}

	if (state.phase === 'shortBreak' || state.phase === 'longBreak') {
		const totalMs = phaseDurationMs('focus', durations);
		return {
			finishedFocusMinutes: null,
			completedBreak: true,
			next: {
				phase: 'focus',
				taskPath: state.taskPath,
				endsAt: null,
				remainingMs: totalMs,
				totalMs,
				cycle: state.cycle,
			},
		};
	}

	return {
		finishedFocusMinutes: null,
		completedBreak: false,
		next: state,
	};
}

export function formatClock(ms: number): string {
	const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function isRunning(state: TimerState): boolean {
	return state.phase !== 'idle' && state.endsAt !== null;
}

function isPhase(value: unknown): value is TimerPhase {
	return (
		value === 'idle' ||
		value === 'focus' ||
		value === 'shortBreak' ||
		value === 'longBreak'
	);
}

import { Notice, TFile } from 'obsidian';
import { openTasksOf, projectOf } from '../data/selectors';
import type ParaCommandPlugin from '../main';
import { resolvePomodoro } from '../settings/settings';
import {
	applyDurationsIfIdle,
	completePhase,
	elapsedMsAt,
	isDue,
	isRunning,
	remainingMsAt,
	resetTimer,
	sanitizeTimerState,
	selectTask,
	startFocus,
	stopToIdle,
	togglePause,
	formatClock,
	type TimerState,
} from './timer';

const STORAGE_TIMER = 'para-command-timer';

type Listener = () => void;

/**
 * Owns the Pomodoro timer lifecycle, localStorage persistence (per-device,
 * never written to synced `data.json`), status bar updates, and session
 * writes into task frontmatter.
 */
export class TimerController {
	private state: TimerState;
	private readonly listeners = new Set<Listener>();
	private statusBarEl: HTMLElement | null = null;
	private completedProjectPromptPath: string | null = null;
	private finishing = false;

	constructor(private readonly plugin: ParaCommandPlugin) {
		const raw: unknown = this.plugin.app.loadLocalStorage(STORAGE_TIMER);
		this.state = sanitizeTimerState(raw, resolvePomodoro(this.plugin.settings));
	}

	start(): void {
		this.statusBarEl = this.plugin.addStatusBarItem();
		this.statusBarEl.addClass('para-statusbar');
		this.statusBarEl.setAttr('title', 'Odak sayacını aç');
		this.statusBarEl.addEventListener('click', () => {
			void this.plugin.openDashboard(false, 'timer');
		});

		this.plugin.registerInterval(
			window.setInterval(() => this.onTick(), 1000),
		);

		this.updateStatusBar();
		// Catch up if a phase expired while Obsidian was closed.
		if (isDue(this.state, Date.now())) {
			void this.finishCurrentPhase();
		}
	}

	getState(): TimerState {
		return this.state;
	}

	getCompletedProjectPromptPath(): string | null {
		return this.completedProjectPromptPath;
	}

	dismissProjectPrompt(): void {
		this.completedProjectPromptPath = null;
		this.emit();
	}

	subscribe(listener: Listener): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	focusTask(taskPath: string, autoStart = true): void {
		this.completedProjectPromptPath = null;
		const durations = resolvePomodoro(this.plugin.settings);
		this.state = autoStart
			? startFocus(this.state, taskPath, durations, Date.now())
			: selectTask(this.state, taskPath);
		this.persistAndEmit();
	}

	clearTask(): void {
		const durations = resolvePomodoro(this.plugin.settings);
		this.state = stopToIdle(
			selectTask(this.state, null),
			durations,
		);
		this.persistAndEmit();
	}

	togglePause(): void {
		const durations = resolvePomodoro(this.plugin.settings);
		this.state = togglePause(this.state, durations, Date.now());
		this.persistAndEmit();
	}

	reset(): void {
		const durations = resolvePomodoro(this.plugin.settings);
		this.state = resetTimer(this.state, durations);
		this.persistAndEmit();
	}

	stopToIdle(): void {
		const durations = resolvePomodoro(this.plugin.settings);
		this.state = stopToIdle(this.state, durations);
		this.persistAndEmit();
	}

	onSettingsChanged(): void {
		const durations = resolvePomodoro(this.plugin.settings);
		const next = applyDurationsIfIdle(this.state, durations);
		if (next !== this.state) {
			this.state = next;
			this.persistAndEmit();
		} else {
			this.emit();
		}
	}

	async finishCurrentPhase(): Promise<void> {
		if (this.finishing || this.state.phase === 'idle') return;
		this.finishing = true;
		try {
			const now = Date.now();
			const durations = resolvePomodoro(this.plugin.settings);
			const result = completePhase(this.state, durations, now);
			const prevTaskPath = this.state.taskPath;

			this.state = result.next;
			this.persistAndEmit();

			if (result.finishedFocusMinutes !== null && prevTaskPath) {
				const file = this.plugin.app.vault.getAbstractFileByPath(prevTaskPath);
				if (file instanceof TFile) {
					await this.plugin.actions.recordFocusSession(
						file,
						result.finishedFocusMinutes,
					);
				}
				const breakLabel =
					result.next.phase === 'longBreak' ? 'uzun mola' : 'kısa mola';
				new Notice(
					`Odak seansı tamamlandı (+${result.finishedFocusMinutes} dk). Sıradaki: ${breakLabel}.`,
				);
			} else if (result.finishedFocusMinutes !== null) {
				new Notice(`Odak seansı tamamlandı (${result.finishedFocusMinutes} dk).`);
			} else if (result.completedBreak) {
				new Notice('Mola bitti. Yeni odak seansına hazırsın.');
			}
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Seans kaydedilemedi: ${msg}`);
		} finally {
			this.finishing = false;
		}
	}

	async completeActiveTask(): Promise<void> {
		const taskPath = this.state.taskPath;
		if (!taskPath) return;
		const file = this.plugin.app.vault.getAbstractFileByPath(taskPath);
		if (!(file instanceof TFile)) {
			new Notice('Görev dosyası bulunamadı.');
			return;
		}

		const now = Date.now();
		const durations = resolvePomodoro(this.plugin.settings);
		const snap = this.plugin.index.snapshot();
		const taskItem = snap.byPath.get(taskPath);
		const project =
			taskItem && taskItem.kind === 'task' ? projectOf(snap, taskItem) : undefined;

		// Record partial focus time if at least 1 minute was spent.
		if (this.state.phase === 'focus') {
			const elapsedMin = Math.floor(elapsedMsAt(this.state, now) / 60_000);
			if (elapsedMin >= 1) {
				await this.plugin.actions.recordFocusSession(file, elapsedMin);
			}
		}

		await this.plugin.actions.setTaskStatus(file, 'done');

		// Check whether this was the last open task in its project (roadmap C5).
		if (project && project.para === 'project' && project.status === 'active') {
			const remainingOpen = openTasksOf(snap, project.path).filter(
				(t) => t.path !== taskPath,
			);
			if (remainingOpen.length === 0) {
				this.completedProjectPromptPath = project.path;
			}
		}

		this.state = createNextIdle(durations);
		this.persistAndEmit();
		new Notice(`Görev tamamlandı: ${file.basename}`);
	}

	private onTick(): void {
		const now = Date.now();
		if (isDue(this.state, now)) {
			void this.finishCurrentPhase();
			return;
		}
		if (isRunning(this.state)) {
			this.updateStatusBar();
			this.emit();
		}
	}

	private updateStatusBar(): void {
		const el = this.statusBarEl;
		if (!el) return;
		const now = Date.now();
		if (this.state.phase === 'idle') {
			el.setText('');
			el.toggleClass('para-statusbar-active', false);
			return;
		}
		const phaseLabel =
			this.state.phase === 'focus'
				? 'Odak'
				: this.state.phase === 'shortBreak'
					? 'Kısa mola'
					: 'Uzun mola';
		const clock = formatClock(remainingMsAt(this.state, now));
		const taskName = this.state.taskPath
			? this.plugin.index.snapshot().byPath.get(this.state.taskPath)?.basename
			: undefined;
		el.setText(taskName ? `${phaseLabel} ${clock} · ${taskName}` : `${phaseLabel} ${clock}`);
		el.toggleClass('para-statusbar-active', isRunning(this.state));
	}

	private persistAndEmit(): void {
		this.plugin.app.saveLocalStorage(STORAGE_TIMER, this.state);
		this.updateStatusBar();
		this.emit();
	}

	private emit(): void {
		for (const listener of this.listeners) {
			try {
				listener();
			} catch (error) {
				console.error('[para-command] timer listener failed', error);
			}
		}
	}
}

function createNextIdle(durations: ReturnType<typeof resolvePomodoro>): TimerState {
	return stopToIdle(
		{
			phase: 'idle',
			taskPath: null,
			endsAt: null,
			remainingMs: durations.focus * 60_000,
			totalMs: durations.focus * 60_000,
			cycle: 0,
		},
		durations,
	);
}

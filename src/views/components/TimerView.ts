import { Notice, setIcon } from 'obsidian';
import {
	activeProjects,
	nextTask,
	projectOf,
	tasksForDay,
	type ParaSnapshot,
} from '../../data/selectors';
import {
	elapsedMsAt,
	formatClock,
	isRunning,
	remainingMsAt,
	remainingRatioAt,
	type TimerPhase,
} from '../../focus/timer';
import type ParaCommandPlugin from '../../main';
import {
	POMODORO_PRESETS,
	resolvePomodoro,
	type PomodoroDurations,
	type PomodoroPresetId,
} from '../../settings/settings';
import type { ContainerItem, TaskItem } from '../../types';
import { CloseProjectModal } from '../../ui/CloseProjectModal';
import { todayISO } from '../../utils/dates';
import { formatMinutes } from '../../utils/format';

const TICK_COUNT = 48;

export interface TimerViewHandle {
	updateTick: () => void;
}

/**
 * Renders the distraction-free `SAYAÇ` stage with a 48-tick radial SVG
 * ring, preset/custom duration selector, cycle dots, session completion,
 * and task completion flow (with "close project?" prompt).
 */
export function renderTimerView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
): TimerViewHandle {
	const timer = plugin.timer;
	const state = timer.getState();
	const durations = resolvePomodoro(plugin.settings);
	const now = Date.now();

	const taskRaw = state.taskPath ? snap.byPath.get(state.taskPath) : undefined;
	const activeTask = taskRaw?.kind === 'task' ? taskRaw : undefined;
	const activeProject = activeTask ? projectOf(snap, activeTask) : undefined;

	const stage = parent.createDiv({ cls: 'para-timer-stage' });

	// Project-completed proactive banner (roadmap C5)
	const promptProjectPath = timer.getCompletedProjectPromptPath();
	if (promptProjectPath) {
		const rawProj = snap.byPath.get(promptProjectPath);
		if (rawProj?.kind === 'container') {
			renderProjectClosedPrompt(stage, plugin, rawProj);
		}
	}

	// Preset / custom duration selector
	renderPresetBar(stage, plugin);

	// Header: area / project eyebrow + task title
	const head = stage.createDiv({ cls: 'para-timer-head' });
	const eyebrowText =
		activeProject?.areaLink ??
		activeProject?.basename ??
		phaseTitle(state.phase);
	head.createDiv({ cls: 'para-timer-eyebrow', text: eyebrowText.toUpperCase() });
	head.createDiv({
		cls: 'para-timer-task-title',
		text: activeTask ? activeTask.basename : 'Serbest odak seansı',
	});
	if (activeTask) {
		const metaParts = [
			activeProject?.basename,
			activeTask.estimate ? `Tahmin ${formatMinutes(activeTask.estimate)}` : undefined,
			activeTask.spent > 0 ? `Harcanan ${formatMinutes(activeTask.spent)}` : undefined,
			activeTask.pomodoros > 0 ? `${activeTask.pomodoros} seans` : undefined,
		].filter(Boolean);
		if (metaParts.length > 0) {
			head.createDiv({ cls: 'para-timer-meta', text: metaParts.join(' · ') });
		}
	}

	// 48-tick radial SVG ring
	const ringWrap = stage.createDiv({ cls: 'para-ring-wrap' });
	const ticks = renderTickRing(ringWrap);
	const center = ringWrap.createDiv({ cls: 'para-ring-center' });
	const clockEl = center.createDiv({ cls: 'para-ring-clock', text: '' });
	const phaseEl = center.createDiv({ cls: 'para-ring-phase', text: '' });

	// Cycle dots toward long break
	const dotsRow = stage.createDiv({ cls: 'para-cycle-dots' });
	for (let i = 0; i < Math.max(1, durations.sessionsBeforeLong); i++) {
		dotsRow.createSpan({
			cls: i < state.cycle ? 'para-cycle-dot para-cycle-dot-done' : 'para-cycle-dot',
		});
	}

	// Controls
	const controls = stage.createDiv({ cls: 'para-timer-controls' });
	const elapsed = elapsedMsAt(state, now);

	if (state.phase === 'idle' && activeTask) {
		const clearTaskBtn = controls.createEl('button', {
			cls: 'para-btn para-btn-ghost',
			text: 'Serbest moda geç',
			attr: { type: 'button' },
		});
		clearTaskBtn.addEventListener('click', () => {
			timer.clearTask();
		});
	} else if (state.phase !== 'idle') {
		const resetBtn = controls.createEl('button', {
			cls: 'para-btn para-btn-ghost',
			text: elapsed > 0 ? 'Sıfırla' : 'Kapat',
			attr: { type: 'button' },
		});
		resetBtn.addEventListener('click', () => {
			if (elapsed > 0) {
				timer.reset();
			} else {
				timer.stopToIdle();
			}
		});
	}

	const running = isRunning(state);
	const primaryLabel =
		state.phase === 'idle'
			? 'Başlat'
			: running
				? 'Duraklat'
				: elapsed > 0
					? 'Devam'
					: state.phase === 'focus'
						? 'Odaklanmayı başlat'
						: 'Molayı başlat';
	const toggleBtn = controls.createEl('button', {
		cls: running ? 'para-btn para-btn-lg' : 'para-btn para-btn-lg para-btn-primary',
		attr: { type: 'button' },
	});
	const toggleIcon = toggleBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(toggleIcon, running ? 'pause' : 'play');
	toggleBtn.createSpan({ text: primaryLabel });
	toggleBtn.addEventListener('click', () => timer.togglePause());

	if (state.phase === 'focus') {
		const endSessionBtn = controls.createEl('button', {
			cls: 'para-btn',
			text: 'Seansı bitir',
			attr: { type: 'button' },
		});
		endSessionBtn.addEventListener('click', () => {
			void timer.finishCurrentPhase();
		});
	} else if (state.phase === 'shortBreak' || state.phase === 'longBreak') {
		const skipBtn = controls.createEl('button', {
			cls: 'para-btn',
			text: 'Molayı atla',
			attr: { type: 'button' },
		});
		skipBtn.addEventListener('click', () => {
			void timer.finishCurrentPhase();
		});
	}

	if (activeTask) {
		const doneBtn = controls.createEl('button', {
			cls: 'para-btn para-btn-primary',
			text: 'Görevi tamamla',
			attr: { type: 'button' },
		});
		doneBtn.addEventListener('click', () => {
			doneBtn.disabled = true;
			void timer.completeActiveTask();
		});
	}

	// Quick task picker when no task is loaded
	if (!activeTask && state.phase === 'idle') {
		renderQuickTaskPicker(stage, plugin, snap);
	}

	const updateTick = (): void => {
		const st = timer.getState();
		const ts = Date.now();
		const isBreak = st.phase === 'shortBreak' || st.phase === 'longBreak';
		const ratio = remainingRatioAt(st, ts);
		const litTicks = Math.round(ratio * TICK_COUNT);
		const activeColor = isBreak ? '#26c485' : '#ff5a1f';

		for (let i = 0; i < ticks.length; i++) {
			const tick = ticks[i];
			if (!tick) continue;
			tick.setAttribute('stroke', i < litTicks ? activeColor : '#2e2e35');
		}

		clockEl.setText(formatClock(remainingMsAt(st, ts)));
		phaseEl.setText(
			st.phase === 'idle'
				? 'Hazır'
				: isRunning(st)
					? phaseTitle(st.phase)
					: `${phaseTitle(st.phase)} · Duraklatıldı`,
		);
	};

	updateTick();
	return { updateTick };
}

function renderTickRing(parent: HTMLElement): SVGLineElement[] {
	const svg = parent.createSvg('svg', {
		cls: 'para-ring-svg',
		attr: {
			viewBox: '0 0 260 260',
			'aria-hidden': 'true',
		},
	});

	const cx = 130;
	const cy = 130;
	const innerR = 104;
	const outerR = 120;
	const ticks: SVGLineElement[] = [];

	for (let i = 0; i < TICK_COUNT; i++) {
		const angle = ((i / TICK_COUNT) * 360 - 90) * (Math.PI / 180);
		const x1 = cx + Math.cos(angle) * innerR;
		const y1 = cy + Math.sin(angle) * innerR;
		const x2 = cx + Math.cos(angle) * outerR;
		const y2 = cy + Math.sin(angle) * outerR;
		const line = svg.createSvg('line', {
			attr: {
				x1: x1.toFixed(2),
				y1: y1.toFixed(2),
				x2: x2.toFixed(2),
				y2: y2.toFixed(2),
				stroke: '#ff5a1f',
				'stroke-width': i % 12 === 0 ? '4' : '3',
				'stroke-linecap': 'round',
			},
		});
		ticks.push(line);
	}

	return ticks;
}

function renderPresetBar(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
): void {
	const wrap = parent.createDiv({ cls: 'para-preset-wrap' });
	const bar = wrap.createDiv({
		cls: 'para-preset-bar',
		attr: { role: 'group', 'aria-label': 'Pomodoro süre profili' },
	});
	const current = plugin.settings.pomodoro.preset;

	const options: Array<{ id: PomodoroPresetId; label: string }> = [
		...POMODORO_PRESETS.map((p) => ({
			id: p.id,
			label: `${p.id === 'classic' ? 'Klasik' : p.id === 'deep' ? 'Derin' : 'Kısa'} ${p.durations.focus}/${p.durations.shortBreak}`,
		})),
		{ id: 'custom', label: 'Özel' },
	];

	for (const opt of options) {
		const btn = bar.createEl('button', {
			cls:
				current === opt.id
					? 'para-preset-pill para-preset-pill-active'
					: 'para-preset-pill',
			text: opt.label,
			attr: {
				type: 'button',
				'aria-pressed': current === opt.id ? 'true' : 'false',
			},
		});
		btn.addEventListener('click', () => {
			if (plugin.settings.pomodoro.preset === opt.id) return;
			plugin.settings.pomodoro.preset = opt.id;
			void plugin.saveSettings().then(() => {
				plugin.timer.onSettingsChanged();
				plugin.refreshViews();
			});
		});
	}

	if (current === 'custom') {
		const row = wrap.createDiv({ cls: 'para-custom-durations' });
		const custom = plugin.settings.pomodoro.custom;
		addMiniDuration(row, plugin, 'focus', 'Odak', custom.focus, 1, 180);
		addMiniDuration(row, plugin, 'shortBreak', 'Kısa', custom.shortBreak, 1, 60);
		addMiniDuration(row, plugin, 'longBreak', 'Uzun', custom.longBreak, 1, 90);
		addMiniDuration(row, plugin, 'sessionsBeforeLong', 'Döngü', custom.sessionsBeforeLong, 1, 12);
	}
}

function addMiniDuration(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	key: keyof PomodoroDurations,
	label: string,
	value: number,
	min: number,
	max: number,
): void {
	const item = parent.createDiv({ cls: 'para-custom-item' });
	item.createSpan({ cls: 'para-meta-text', text: label });
	const input = item.createEl('input', {
		cls: 'para-num-mini',
		attr: {
			type: 'number',
			min: String(min),
			max: String(max),
			value: String(value),
			'aria-label': label,
		},
	});
	input.addEventListener('change', () => {
		const n = Number(input.value);
		if (!Number.isInteger(n) || n < min || n > max) {
			input.value = String(plugin.settings.pomodoro.custom[key]);
			new Notice(`${label} ${min}–${max} arasında tam sayı olmalı.`);
			return;
		}
		plugin.settings.pomodoro.custom[key] = n;
		void plugin.saveSettings().then(() => {
			plugin.timer.onSettingsChanged();
			plugin.refreshViews();
		});
	});
}

function renderQuickTaskPicker(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
): void {
	const today = todayISO();
	const seen = new Set<string>();
	const choices: TaskItem[] = [];

	for (const t of tasksForDay(snap, today, today)) {
		if (!seen.has(t.path)) {
			seen.add(t.path);
			choices.push(t);
		}
	}
	for (const proj of activeProjects(snap)) {
		const next = nextTask(snap, proj.path);
		if (next && !seen.has(next.path)) {
			seen.add(next.path);
			choices.push(next);
		}
		if (choices.length >= 6) break;
	}

	if (choices.length === 0) return;

	const box = parent.createDiv({ cls: 'para-timer-picker' });
	box.createDiv({ cls: 'para-label', text: 'Bir görev seç ve odaklan' });
	const list = box.createDiv({ cls: 'para-timer-picker-list' });
	for (const task of choices.slice(0, 5)) {
		const btn = list.createEl('button', {
			cls: 'para-timer-pick-item',
			attr: { type: 'button' },
		});
		btn.createSpan({ cls: 'para-timer-pick-title', text: task.basename });
		const proj = projectOf(snap, task);
		if (proj) btn.createSpan({ cls: 'para-chip', text: proj.basename });
		btn.addEventListener('click', () => {
			plugin.timer.focusTask(task.path, false);
		});
	}
}

function renderProjectClosedPrompt(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	project: ContainerItem,
): void {
	const banner = parent.createDiv({ cls: 'para-banner para-banner-ok para-timer-banner' });
	banner.createSpan({
		text: `"${project.basename}" projesinde açık görev kalmadı. Kapatıp arşive taşıyalım mı?`,
	});
	const actions = banner.createDiv({ cls: 'para-inbox-actions' });
	const dismissBtn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Şimdi değil',
		attr: { type: 'button' },
	});
	dismissBtn.addEventListener('click', () => plugin.timer.dismissProjectPrompt());

	const closeBtn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-primary',
		text: 'Projeyi kapat',
		attr: { type: 'button' },
	});
	closeBtn.addEventListener('click', () => {
		new CloseProjectModal(plugin.app, plugin, project, 0, () => {
			plugin.timer.dismissProjectPrompt();
		}).open();
	});
}

function phaseTitle(phase: TimerPhase): string {
	switch (phase) {
		case 'focus':
			return 'Odak seansı';
		case 'shortBreak':
			return 'Kısa mola';
		case 'longBreak':
			return 'Uzun mola';
		case 'idle':
			return 'Derin odak';
	}
}

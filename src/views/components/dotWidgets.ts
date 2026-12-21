import {
	activeProjects,
	areas,
	completedOnDay,
	completedStreak,
	inboxCount,
	tasksForDay,
	weeklyActivity,
	type DayActivity,
	type ParaSnapshot,
} from '../../data/selectors';
import {
	elapsedMsAt,
	formatClock,
	isRunning,
	remainingMsAt,
} from '../../focus/timer';
import type ParaCommandPlugin from '../../main';
import { resolvePomodoro } from '../../settings/settings';
import {
	clamp,
	DIM,
	drawDisc,
	drawDot,
	drawHeader,
	drawRoundRect,
	drawText,
	easeOutCubic,
	easeOutQuint,
	GRID,
	layoutText,
	mountWidget,
	NEVER,
	OFF,
	prefersReducedMotion,
	seededRandom,
	truncateLabel,
	VW,
	VX,
	VY,
	WH,
	type DrawCtx,
	type FlipState,
	type WidgetImpl,
} from './dotCanvas';

/** Renders the 4-card Dot-Matrix widget strip on `BUGÜN.`. */
export function renderDotWidgetStrip(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	selectedDay: string,
	today: string,
): void {
	const grid = parent.createDiv({
		cls: 'para-dot-grid',
		attr: { 'aria-label': 'Canlı özet widgetları' },
	});

	const dayTasks = tasksForDay(snap, selectedDay, today);
	const doneToday = completedOnDay(snap, selectedDay);
	const totalToday = dayTasks.length + doneToday.length;
	const pct = totalToday > 0 ? Math.round((doneToday.length / totalToday) * 100) : 0;
	const activity = weeklyActivity(snap, selectedDay, today);
	const streak = completedStreak(snap, today);
	const doneOnRealToday = completedOnDay(snap, today).length > 0;

	const paraCounts = [
		{ label: 'Proje', count: activeProjects(snap).length },
		{ label: 'Alan', count: areas(snap).length },
		{ label: 'Kaynak', count: snap.containers.filter((c) => c.para === 'resource').length },
		{ label: 'Inbox', count: inboxCount(snap) },
	];

	// 1. İlerleme (flip-disc % + 7-day dot matrix)
	const progressCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Planlayıcıyı aç',
			'aria-label': `Günlük ilerleme yüzde ${pct}`,
		},
	});
	progressCard.addEventListener('click', () => plugin.setActiveTab('planner'));
	progressCard.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') {
			evt.preventDefault();
			plugin.setActiveTab('planner');
		}
	});
	mountWidget(progressCard, (dc) =>
		createProgressWidget(dc, pct, doneToday.length, totalToday, activity, selectedDay),
	);

	// 2. Odak (interactive dot-matrix Pomodoro timer synced with plugin.timer)
	const focusCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Odak sayacını başlat veya duraklat',
			'aria-label': 'Canlı odak sayacı widgetı',
		},
	});
	const toggleTimer = (): void => {
		plugin.timer.togglePause();
		plugin.refreshViews();
	};
	focusCard.addEventListener('click', toggleTimer);
	focusCard.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') {
			evt.preventDefault();
			toggleTimer();
		}
	});
	mountWidget(focusCard, (dc) => createFocusWidget(dc, plugin, snap));

	// 3. Seri (streak odometer + 7-day pulsing vertical bars)
	const streakCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Odak haritasını aç',
			'aria-label': `${streak} günlük tamamlama serisi`,
		},
	});
	streakCard.addEventListener('click', () => plugin.setActiveTab('focus'));
	streakCard.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') {
			evt.preventDefault();
			plugin.setActiveTab('focus');
		}
	});
	mountWidget(streakCard, (dc) =>
		createStreakWidget(dc, streak, activity, today, doneOnRealToday),
	);

	// 4. PARA Dengesi (falling dot-grain columns)
	const paraCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Tıkla: noktaları yeniden doldur',
			'aria-label': 'PARA kategori dağılımı',
		},
	});
	mountWidget(paraCard, (dc) => createParaBalanceWidget(dc, paraCard, paraCounts));
}

function createProgressWidget(
	dc: DrawCtx,
	pct: number,
	done: number,
	total: number,
	activity: DayActivity[],
	selectedDay: string,
): WidgetImpl {
	const tStart = performance.now() / 1000;
	const text = `${pct}%`;
	const rawLayout = layoutText(text);
	const numLayout = layoutText(text, Math.floor((23 - rawLayout.w) / 2));

	const maxLoad = Math.max(1, ...activity.map((d) => d.planned + d.done));
	const barLevels = activity.map((d) => {
		const load = d.planned + d.done;
		return load === 0 ? 0 : Math.max(1, Math.round((load / maxLoad) * 6));
	});

	return {
		busy: (t) => (!dc.reduce && t - tStart < 1.25) || dc.isInside(),
		draw: (t) => {
			drawHeader(dc.ctx, 'İlerleme', selectedDay);
			const pitch = 10;
			const radius = 3.9;
			const topStartX = VX + (VW - 22 * pitch) / 2;

			for (let col = 0; col < 23; col++) {
				for (let r = 0; r < 7; r++) {
					const lit = numLayout.set.has(`${col},${r}`);
					let st: FlipState = { lit };
					if (!dc.reduce && lit) {
						const start = tStart + 0.05 + col * 0.018 + r * 0.008;
						if (t < start) st = { lit: false };
						else if (t < start + 0.2) st = { p: (t - start) / 0.2, from: false, to: true };
					}
					drawDisc(dc.ctx, topStartX + col * pitch, VY + 5 + r * pitch, radius, WH, OFF, st);
				}
			}

			// Evenly centered 7-day load matrix: 7 * 2 dots + 6 * 1 gap = 20 cols
			const baseY = VY + 100;
			const hover = dc.getHover();
			const startX = VX + (VW - 19 * pitch) / 2;
			let hoverDay = -1;
			if (hover && hover[1] > baseY - 12 && hover[1] < baseY + 64) {
				const rawCol = Math.round((hover[0] - startX) / pitch);
				if (rawCol >= 0 && rawCol <= 19) {
					hoverDay = Math.min(6, Math.floor(rawCol / 3));
				}
			}

			for (let dIdx = 0; dIdx < 7; dIdx++) {
				const lv = barLevels[dIdx] ?? 0;
				const dayIsHovered = dIdx === hoverDay;
				const dayIsSelected = activity[dIdx]?.iso === selectedDay;

				for (let sub = 0; sub < 2; sub++) {
					const col = dIdx * 3 + sub;
					for (let r = 0; r < 6; r++) {
						const lit = 5 - r < lv;
						let st: FlipState = { lit };
						if (!dc.reduce && lit) {
							const start = tStart + 0.14 + col * 0.018 + (5 - r) * 0.01;
							if (t < start) st = { lit: false };
							else if (t < start + 0.2) st = { p: (t - start) / 0.2, from: false, to: true };
						}
						const onColor = dayIsHovered
							? WH
							: dayIsSelected
								? dc.accent
								: '#9a9aa4';
						drawDisc(
							dc.ctx,
							startX + col * pitch,
							baseY + r * pitch,
							radius,
							onColor,
							OFF,
							st,
						);
					}
				}
			}

			if (hoverDay >= 0 && activity[hoverDay]) {
				const d = activity[hoverDay]!;
				drawText(dc.ctx, d.shortLabel, VX, VY + 176, 12, DIM);
				drawText(
					dc.ctx,
					`${d.done} / ${d.done + d.planned} görev`,
					VX + VW,
					VY + 176,
					12,
					WH,
					600,
					'right',
				);
			} else {
				drawText(dc.ctx, `${done} / ${total} görev`, VX, VY + 176, 12, DIM);
				drawText(dc.ctx, `${pct}%`, VX + VW, VY + 176, 12, WH, 600, 'right');
			}
		},
	};
}

function createFocusWidget(
	dc: DrawCtx,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
): WidgetImpl {
	const CELLS = 30;
	const cellW = (VW - 9 * 4) / 10;

	return {
		busy: () => isRunning(plugin.timer.getState()),
		draw: () => {
			const st = plugin.timer.getState();
			const durations = resolvePomodoro(plugin.settings);
			const nowMs = Date.now();
			const running = isRunning(st);
			const remMs = remainingMsAt(st, nowMs);
			const elapsedMs = elapsedMsAt(st, nowMs);
			const clock = formatClock(remMs);
			const sessionNum = Math.min(durations.sessionsBeforeLong, st.cycle + 1);
			const isBreak = st.phase === 'shortBreak' || st.phase === 'longBreak';
			const activeColor = isBreak ? '#22c55e' : dc.accent;

			drawHeader(
				dc.ctx,
				'Odak',
				isBreak ? 'Mola · aktif' : `Seans ${sessionNum} / ${durations.sessionsBeforeLong}`,
			);

			const layout = layoutText(clock);
			const clockColor = running ? WH : st.phase === 'idle' ? '#e4e4e7' : WH;
			const stepX = 7.4;
			const visualW = Math.max(0, (layout.w - 1) * stepX);
			const startX = VX + (VW - visualW) / 2;
			for (const [c, r] of layout.dots) {
				drawDot(dc.ctx, startX + c * stepX, VY + 4 + r * 7.8, 2.7, clockColor);
			}

			const progress =
				st.totalMs > 0 ? clamp((elapsedMs / st.totalMs) * CELLS, 0, CELLS) : 0;

			for (let i = 0; i < CELLS; i++) {
				const col = i % 10;
				const row = Math.floor(i / 10);
				const X = VX + col * (cellW + 4);
				const Y = VY + 84 + row * 24;
				const k = clamp(progress - i);

				if (k > 0 && k < 1) {
					dc.ctx.fillStyle = '#202026';
					drawRoundRect(dc.ctx, X, Y, cellW, 20, 6);
					dc.ctx.fill();
					dc.ctx.fillStyle = activeColor;
					drawRoundRect(dc.ctx, X, Y + 20 * k, cellW, 20 * (1 - k), 6);
					dc.ctx.fill();
				} else if (k >= 1) {
					const s = 0.38;
					dc.ctx.fillStyle = '#202026';
					drawRoundRect(
						dc.ctx,
						X + (cellW * (1 - s)) / 2,
						Y + (20 * (1 - s)) / 2,
						cellW * s,
						20 * s,
						3.5,
					);
					dc.ctx.fill();
				} else {
					dc.ctx.fillStyle = running ? WH : st.phase === 'idle' ? '#9e9ea8' : '#b8b8c2';
					drawRoundRect(dc.ctx, X, Y, cellW, 20, 6);
					dc.ctx.fill();
				}
			}

			const taskName = st.taskPath
				? snap.byPath.get(st.taskPath)?.basename ?? 'Serbest odak'
				: 'Serbest odak';
			drawText(dc.ctx, truncateLabel(taskName, 16), VX, VY + 176, 12, DIM);
			drawText(
				dc.ctx,
				running ? 'Duraklat' : st.phase === 'idle' ? 'Başlat' : 'Devam',
				VX + VW,
				VY + 176,
				12,
				running ? activeColor : WH,
				600,
				'right',
			);
		},
	};
}

function createStreakWidget(
	dc: DrawCtx,
	streak: number,
	activity: DayActivity[],
	today: string,
	doneToday: boolean,
): WidgetImpl {
	const tStart = performance.now() / 1000;
	const maxDone = Math.max(1, ...activity.map((d) => d.done));
	const streakLayout = layoutText(String(streak));

	return {
		busy: (t) => (!dc.reduce && t - tStart < 1.5) || (!doneToday && !dc.reduce),
		draw: (t) => {
			drawHeader(dc.ctx, 'Seri', doneToday ? 'Bugün tamam' : 'Bu hafta');

			const p = 6;
			for (const [c, r] of streakLayout.dots) {
				drawDot(dc.ctx, VX + 3 + c * p, VY + 3 + r * p, 2.2, doneToday ? WH : '#d4d4d8');
			}
			drawText(dc.ctx, 'gün seri', VX + (streakLayout.w - 1) * p + 12, VY + 29, 12, DIM);

			const colX = (k: number): number => VX + VW / 14 + (k * VW) / 7;
			for (let k = 0; k < 7; k++) {
				const d = activity[k];
				const isToday = d?.iso === today;
				const level = d && d.done > 0 ? Math.max(1, Math.round((d.done / maxDone) * 9)) : 0;

				for (let r = 0; r < 9; r++) {
					const X = colX(k);
					const Y = VY + 68 + (8 - r) * 11.5;

					if (isToday) {
						drawDot(dc.ctx, X, Y, 3.2, OFF);
						if (!doneToday && !dc.reduce) {
							const pulse = 0.14 * (0.5 + 0.5 * Math.sin(t * 3 - r * 0.5));
							drawDot(dc.ctx, X, Y, 3.2, dc.accent, pulse);
						} else if (r < level) {
							const onT = tStart + r * 0.06 * (dc.reduce ? 0 : 1);
							const a = clamp((t - onT) / 0.14);
							const s = 1 + 0.25 * (1 - easeOutCubic((t - onT) / 0.28));
							drawDot(dc.ctx, X, Y, 3.2 * s, dc.accent, a);
						}
					} else {
						drawDot(dc.ctx, X, Y, 3.2, r < level ? WH : OFF, r < level ? 0.85 : 1);
					}
				}

				drawText(
					dc.ctx,
					d?.initial ?? '·',
					colX(k),
					VY + 176,
					12,
					isToday ? dc.accent : DIM,
					isToday ? 600 : 400,
					'center',
				);
			}
		},
	};
}

interface Grain {
	g: number;
	r: number;
	k: number;
	start: number;
}

function createParaBalanceWidget(
	dc: DrawCtx,
	card: HTMLElement,
	buckets: Array<{ label: string; count: number }>,
): WidgetImpl {
	const maxCount = Math.max(1, ...buckets.map((b) => b.count));
	const styles: Array<[string, number]> = [
		[dc.accent, 1],
		[WH, 0.88],
		[dc.accent, 0.5],
		[DIM, 1],
	];
	const cols = buckets.map((b, i) => ({
		...b,
		h: b.count === 0 ? 0 : Math.max(1, Math.round((b.count / maxCount) * 14)),
		color: styles[i]?.[0] ?? WH,
		alpha: styles[i]?.[1] ?? 1,
	}));
	const total = cols.reduce((s, c) => s + c.count, 0);

	const sp = 9;
	const colWidth = 4 * sp + 9;
	const gap = (VW - 4 * colWidth) / 3;
	const gx = (g: number): number => VX + 4.5 + g * (colWidth + gap);

	let grains: Grain[] = [];
	let tPour = NEVER;

	const build = (t0: number): void => {
		const rnd = seededRandom(11 + (Math.floor(t0 * 10) % 97));
		const tmp: Array<Grain & { ord: number }> = [];
		cols.forEach((col, g) => {
			for (let r = 0; r < col.h; r++) {
				for (let k = 0; k < 5; k++) {
					tmp.push({ g, r, k, ord: r + rnd() * 1.4, start: 0 });
				}
			}
		});
		tmp.sort((a, b) => a.ord - b.ord);
		grains = tmp.map((item, i) => ({
			g: item.g,
			r: item.r,
			k: item.k,
			start: t0 + (dc.reduce ? 0 : i * 0.011),
		}));
		tPour = t0;
	};

	build(performance.now() / 1000 + 0.08);

	card.addEventListener('click', () => {
		build(performance.now() / 1000);
		dc.wake();
	});
	card.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') {
			evt.preventDefault();
			build(performance.now() / 1000);
			dc.wake();
		}
	});

	return {
		busy: (t) => (!dc.reduce && t - tPour < 2.4) || dc.isInside(),
		draw: (t) => {
			const hover = dc.getHover();
			let hg = -1;
			if (hover) {
				for (let g = 0; g < 4; g++) {
					if (hover[0] > gx(g) - 10 && hover[0] < gx(g) + 4 * sp + 10) hg = g;
				}
			}

			drawHeader(
				dc.ctx,
				'PARA',
				hg >= 0 ? `${cols[hg]!.label} · ${cols[hg]!.count}` : `${total} kayıt`,
			);

			const floor = VY + 160;
			for (let g = 0; g < 4; g++) {
				for (let r = 0; r < 15; r++) {
					for (let k = 0; k < 5; k++) {
						drawDot(dc.ctx, gx(g) + k * sp, floor - 4.5 - r * sp, 1.35, GRID);
					}
				}
				drawText(
					dc.ctx,
					cols[g]!.label,
					gx(g) - 4.5 + colWidth / 2,
					VY + 176,
					12,
					g === hg ? WH : DIM,
					g === hg ? 600 : 400,
					'center',
				);
			}

			dc.ctx.save();
			drawRoundRect(dc.ctx, VX - 6, VY - 2, VW + 12, 166, 0);
			dc.ctx.clip();

			const gravity = 2500;
			for (const q of grains) {
				if (t < q.start) continue;
				const col = cols[q.g]!;
				const X = gx(q.g) + q.k * sp;
				const targetY = floor - 4.5 - q.r * sp;
				const startY = VY - 6;
				const fallDur = Math.sqrt((2 * (targetY - startY)) / gravity);
				const lt = t - q.start;

				let Y = targetY;
				let alpha = 1;
				if (lt < fallDur && !dc.reduce) {
					Y = startY + 0.5 * gravity * lt * lt;
					alpha = clamp(lt / 0.08);
				} else if (!dc.reduce) {
					const b = lt - fallDur;
					const bounce = easeOutQuint(1 - clamp(b / 0.16));
					Y = targetY - Math.max(0, Math.sin(clamp(b / 0.16) * Math.PI)) * 2.1 * bounce;
				}
				const dimMul = hg >= 0 && hg !== q.g ? 0.35 : 1;
				drawDot(dc.ctx, X, Y, 3.3, col.color, alpha * col.alpha * dimMul);
			}
			dc.ctx.restore();
		},
	};
}

// ---------------------------------------------------------------------------
// Hero Data-Driven Dot-Matrix Mood Field (replaces the old SVG ribbon wave)

export interface MoodMatrixInput {
	dayKey: string;
	openCount: number;
	doneCount: number;
	overdueCount: number;
	spentMinutes: number;
}

/**
 * Ambient 32×7 Canvas dot-matrix field next to the `BUGÜN.` headline:
 * - Calm day (no open/done/focus): quiet neutral gray wave
 * - Productive day (completed tasks / focus minutes): emerald (`#22c55e`) & white dots blossom
 * - Heavy / overdue day (many open to-dos or overdue): crimson (`#ff3b30`) dots multiply
 */
export function renderHeroDotMatrix(
	parent: HTMLElement,
	input: MoodMatrixInput,
): void {
	const load = input.openCount + input.overdueCount * 1.6;
	const focusPower = input.spentMinutes / 100 + input.doneCount * 0.28;

	const moodLabel =
		input.overdueCount > 0
			? `Yoğun · ${input.overdueCount} gecikmiş`
			: load >= 5
				? `Yoğun gün · ${input.openCount} açık`
				: focusPower >= 0.9 && input.openCount === 0
					? `Çok verimli · ${input.spentMinutes} dk`
					: focusPower >= 0.45
						? `Verimli akış · ${input.spentMinutes} dk`
						: load > 0
							? `Dengeli · ${input.openCount} açık`
							: 'Sakin gün';

	const wrap = parent.createDiv({
		cls: 'para-mood-wrap',
		attr: { title: moodLabel, 'aria-label': `Günün nabzı: ${moodLabel}` },
	});
	const canvas = wrap.createEl('canvas', { cls: 'para-mood-canvas' });
	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	const W = 320;
	const H = 68;
	const COLS = 32;
	const ROWS = 7;
	const PITCH_X = 9.8;
	const PITCH_Y = 8.4;
	const startX = (W - (COLS - 1) * PITCH_X) / 2;
	const startY = (H - (ROWS - 1) * PITCH_Y) / 2;

	// Deterministic color role map seeded by dayKey
	let seed = 7;
	for (let i = 0; i < input.dayKey.length; i++) {
		seed = (seed * 31 + input.dayKey.charCodeAt(i)) | 0;
	}
	const rnd = seededRandom(Math.abs(seed) || 13);

	const redShare = clamp(input.openCount * 0.085 + input.overdueCount * 0.16, 0, 0.72);
	const greenShare = clamp(input.doneCount * 0.1 + input.spentMinutes / 180, 0, 0.65);

	// Assign each cell a stable threshold so ratios cleanly map to visual density
	const roles: Array<'red' | 'green' | 'white' | 'gray'> = [];
	for (let i = 0; i < COLS * ROWS; i++) {
		const roll = rnd();
		if (roll < redShare) roles.push('red');
		else if (roll < redShare + greenShare) roles.push('green');
		else if (roll < redShare + greenShare + (load > 0 || focusPower > 0 ? 0.14 : 0.04)) {
			roles.push('white');
		} else {
			roles.push('gray');
		}
	}

	const isCalm = load === 0 && focusPower === 0;
	const reduce = prefersReducedMotion();

	let dpr = 1;
	const resize = (): void => {
		const width = wrap.getBoundingClientRect().width;
		dpr = Math.min(3, (window.devicePixelRatio || 1) * (width / W || 1));
		canvas.width = Math.max(1, Math.round(W * dpr));
		canvas.height = Math.max(1, Math.round(H * dpr));
	};
	resize();

	const ro = new ResizeObserver(resize);
	ro.observe(wrap);

	let raf = 0;
	const cleanup = (): void => {
		ro.disconnect();
		if (raf) {
			window.cancelAnimationFrame(raf);
			raf = 0;
		}
	};

	const renderFrame = (): void => {
		raf = 0;
		if (!wrap.isConnected) {
			cleanup();
			return;
		}
		const t = performance.now() / 1000;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, W, H);

		const waveSpeed = isCalm ? 0.35 : 0.75 + Math.min(1.2, load * 0.12);
		const waveAmp = isCalm ? 1.1 : clamp(1.3 + (load + focusPower) * 0.25, 1.3, 2.5);

		for (let c = 0; c < COLS; c++) {
			const phase = c * 0.28 - (reduce ? 0 : t * waveSpeed);
			const centerRow =
				(ROWS - 1) / 2 + Math.sin(phase) * waveAmp * 0.62 + Math.cos(phase * 0.55) * 0.45;
			const spread = isCalm ? 1.9 : clamp(1.9 + (load + focusPower) * 0.28, 1.9, 3.3);
			const edgeFade = Math.sin((c / (COLS - 1)) * Math.PI);

			for (let r = 0; r < ROWS; r++) {
				const dist = Math.abs(r - centerRow);
				const active = dist <= spread * (0.55 + 0.45 * edgeFade);
				const X = startX + c * PITCH_X;
				const Y = startY + r * PITCH_Y;

				if (!active) {
					drawDot(ctx, X, Y, 1.35, GRID, 0.45 + 0.35 * edgeFade);
					continue;
				}

				const role = roles[r * COLS + c]!;
				const shimmer = reduce ? 1 : 0.78 + 0.22 * Math.sin(t * 2 + c * 0.37 + r * 0.8);
				const intensity = clamp(1 - dist / (spread + 0.8), 0.3, 1) * (0.45 + 0.55 * edgeFade);

				let color = '#52525b';
				let radius = 2.6;
				if (role === 'red') {
					color = '#ff3b30';
					radius = 2.95;
				} else if (role === 'green') {
					color = '#22c55e';
					radius = 2.85;
				} else if (role === 'white') {
					color = '#e4e4e7';
					radius = 2.75;
				} else {
					color = isCalm ? '#52525b' : '#71717a';
					radius = 2.4;
				}

				drawDot(ctx, X, Y, radius * (0.85 + 0.15 * intensity), color, intensity * shimmer);
			}
		}

		if (!reduce) {
			raf = window.requestAnimationFrame(renderFrame);
		}
	};

	renderFrame();
	wrap.createDiv({ cls: 'para-mood-caption', text: moodLabel });
}

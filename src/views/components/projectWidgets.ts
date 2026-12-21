import { dateBoundsForRange } from '../../data/focusMap';
import {
	activeProjects,
	openTasksOf,
	projectProgress,
	spentInProjects,
	stuckProjects,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { ContainerItem } from '../../types';
import { daysBetween } from '../../utils/dates';
import { formatMinutes } from '../../utils/format';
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

/**
 * 4-card Dot-Matrix widget strip for the `PROJECTS.` screen:
 * 1. **Kapasite** (`steps` flip-disc): active / WIP limit ratio + slot bars
 * 2. **Tamamlanma** (`sleep` falling dot-grain): top 4 active projects progress
 * 3. **Nabız** (`heart` live oscilloscope): weekly focus pulse + stuck alert
 * 4. **Teslim** (`training` countdown): nearest deadline odometer + urgency bars
 */
export function renderProjectWidgetStrip(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	today: string,
): void {
	const grid = parent.createDiv({
		cls: 'para-dot-grid',
		attr: { 'aria-label': 'Projeler özet widgetları' },
	});

	const active = activeProjects(snap).sort((a, b) =>
		(a.due ?? '9999-99-99').localeCompare(b.due ?? '9999-99-99') ||
		a.basename.localeCompare(b.basename),
	);
	const wipLimit = Math.max(1, plugin.settings.wipLimit);
	const stuckCount = stuckProjects(snap).length;

	// 1. Kapasite / WIP (flip-disc ratio + slot matrix)
	const wipCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Odak haritasını aç',
			'aria-label': `Aktif proje kapasitesi ${active.length} / ${wipLimit}`,
		},
	});
	wipCard.addEventListener('click', () => plugin.setActiveTab('focus'));
	wipCard.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') {
			evt.preventDefault();
			plugin.setActiveTab('focus');
		}
	});
	mountWidget(wipCard, (dc) =>
		createWipWidget(dc, active.length, wipLimit, stuckCount),
	);

	// 2. Tamamlanma (falling dot-grain per top 4 active projects)
	const progCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Tıkla: noktaları yeniden doldur',
			'aria-label': 'Aktif proje tamamlanma oranları',
		},
	});
	mountWidget(progCard, (dc) => createCompletionWidget(dc, progCard, snap, active));

	// 3. Nabız (live sweeping dot-matrix oscilloscope from embed.html!)
	const weekBounds = dateBoundsForRange('week', today);
	const weekSpent = spentInProjects(
		snap,
		active.map((p) => p.path),
		weekBounds,
	);
	const openTotal = active.reduce(
		(sum, p) => sum + openTasksOf(snap, p.path).length,
		0,
	);
	const pulseCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Odak sayacını aç',
			'aria-label': `Haftalık proje odağı ${formatMinutes(weekSpent)}`,
		},
	});
	pulseCard.addEventListener('click', () => plugin.setActiveTab('timer'));
	pulseCard.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') {
			evt.preventDefault();
			plugin.setActiveTab('timer');
		}
	});
	mountWidget(pulseCard, (dc) =>
		createPulseWidget(dc, weekSpent, openTotal, active.length, stuckCount),
	);

	// 4. Teslim (nearest due countdown odometer + active project urgency bars)
	const dueCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'En yakın hedef tarihli projeyi aç',
			'aria-label': 'Yaklaşan proje teslim tarihleri',
		},
	});
	const nearest = active.find((p) => p.due !== undefined);
	if (nearest) {
		dueCard.addEventListener('click', () => plugin.openProjectDetail(nearest.path));
		dueCard.addEventListener('keydown', (evt) => {
			if (evt.key === 'Enter' || evt.key === ' ') {
				evt.preventDefault();
				plugin.openProjectDetail(nearest.path);
			}
		});
	}
	mountWidget(dueCard, (dc) => createDeadlineWidget(dc, active, today));
}

// ---------------------------------------------------------------------------
// 1. WIP Capacity Widget (`steps` flip-disc archetype)

function createWipWidget(
	dc: DrawCtx,
	activeCount: number,
	limit: number,
	stuckCount: number,
): WidgetImpl {
	const tStart = performance.now() / 1000;
	const text = `${activeCount}/${limit}`;
	const rawLayout = layoutText(text);
	const numLayout = layoutText(text, Math.floor((23 - rawLayout.w) / 2));
	const over = activeCount > limit;
	const slots = Math.max(limit, activeCount);

	return {
		busy: (t) => !dc.reduce && t - tStart < 1.25,
		draw: (t) => {
			drawHeader(
				dc.ctx,
				'Kapasite',
				over ? 'Sınır aşıldı' : stuckCount > 0 ? `${stuckCount} takılı` : 'Dengeli',
			);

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
					drawDisc(
						dc.ctx,
						topStartX + col * pitch,
						VY + 5 + r * pitch,
						radius,
						over ? dc.accent : WH,
						OFF,
						st,
					);
				}
			}

			// Slot pill grid (up to 14 slots shown across 1 or 2 rows)
			const shown = Math.min(14, slots);
			const cols = Math.min(7, shown);
			const gap = 5;
			const pillW = (VW - (cols - 1) * gap) / cols;
			const rows = Math.ceil(shown / cols);
			const baseY = rows === 1 ? VY + 114 : VY + 100;

			for (let i = 0; i < shown; i++) {
				const c = i % cols;
				const r = Math.floor(i / cols);
				const X = VX + c * (pillW + gap);
				const Y = baseY + r * 26;
				const isOverflow = i >= limit && i < activeCount;
				const isFilled = i < activeCount;

				dc.ctx.fillStyle = isOverflow
					? dc.accent
					: isFilled
						? WH
						: '#202026';
				drawRoundRect(dc.ctx, X, Y, pillW, 18, 5);
				dc.ctx.fill();
			}

			drawText(dc.ctx, `WIP sınırı: ${limit}`, VX, VY + 176, 12, DIM);
			drawText(
				dc.ctx,
				over ? `+${activeCount - limit} fazla` : `${Math.max(0, limit - activeCount)} boş`,
				VX + VW,
				VY + 176,
				12,
				over ? dc.accent : WH,
				600,
				'right',
			);
		},
	};
}

// ---------------------------------------------------------------------------
// 2. Completion Grain Widget (`sleep` falling dot-grain archetype)

interface Grain {
	g: number;
	r: number;
	k: number;
	start: number;
}

function createCompletionWidget(
	dc: DrawCtx,
	card: HTMLElement,
	snap: ParaSnapshot,
	active: ContainerItem[],
): WidgetImpl {
	const top4 = active.slice(0, 4);
	const totalDone = active.reduce((s, p) => s + projectProgress(snap, p.path).done, 0);
	const totalTasks = active.reduce((s, p) => s + projectProgress(snap, p.path).total, 0);
	const overallPct = totalTasks > 0 ? Math.round((totalDone / totalTasks) * 100) : 0;

	const styles: Array<[string, number]> = [
		[dc.accent, 1],
		[WH, 0.88],
		[dc.accent, 0.5],
		[DIM, 1],
	];
	const cols = Array.from({ length: 4 }, (_, i) => {
		const p = top4[i];
		if (!p) {
			return { label: '—', done: 0, total: 0, h: 0, color: styles[i]![0], alpha: 0.4 };
		}
		const pr = projectProgress(snap, p.path);
		return {
			label: truncateLabel(p.basename, 7),
			fullName: p.basename,
			done: pr.done,
			total: pr.total,
			h: pr.total === 0 ? 0 : Math.max(1, Math.round(pr.ratio * 14)),
			color: styles[i]![0],
			alpha: styles[i]![1],
		};
	});

	const sp = 9;
	const colWidth = 4 * sp + 9;
	const gap = (VW - 4 * colWidth) / 3;
	const gx = (g: number): number => VX + 4.5 + g * (colWidth + gap);

	let grains: Grain[] = [];
	let tPour = NEVER;

	const build = (t0: number): void => {
		const rnd = seededRandom(23 + (Math.floor(t0 * 10) % 97));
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

			const sub =
				hg >= 0 && cols[hg]!.total > 0
					? `${cols[hg]!.done}/${cols[hg]!.total} görev`
					: `${totalDone}/${totalTasks} görev · %${overallPct}`;
			drawHeader(dc.ctx, 'İlerleme', sub);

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
					10.5,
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
// 3. Weekly Focus Pulse Widget (`heart` live oscilloscope archetype)

function createPulseWidget(
	dc: DrawCtx,
	weekSpent: number,
	openTotal: number,
	activeCount: number,
	stuckCount: number,
): WidgetImpl {
	const bpmBase = activeCount > 0 ? clamp(58 + Math.round(weekSpent / 8), 58, 128) : 48;
	const BEAT = 60 / bpmBase;
	const SWEEP = 4;
	const COLS = 29;
	const ROWS = 13;
	const DT = SWEEP / COLS;

	const ecg = (s: number): number => {
		const p = (((s % BEAT) + BEAT) % BEAT) / BEAT;
		const g = (c: number, w: number, h: number): number =>
			h * Math.exp(-Math.pow((p - c) / w, 2));
		return g(0.12, 0.035, 0.12) - g(0.3, 0.008, 0.18) + g(0.33, 0.011, 1) - g(0.365, 0.01, 0.32) + g(0.58, 0.055, 0.26);
	};

	const numLayout = layoutText(String(weekSpent));

	return {
		busy: () => !dc.reduce,
		draw: (t) => {
			drawHeader(
				dc.ctx,
				'Nabız',
				stuckCount > 0 ? `${stuckCount} takılı proje` : activeCount > 0 ? 'Akışta' : 'Boşta',
			);

			const bt = Math.floor(t / BEAT) * BEAT + 0.33 * BEAT;
			const flash = dc.reduce
				? 0
				: t >= bt
					? Math.exp(-(t - bt) / 0.25)
					: Math.exp(-(t - bt + BEAT) / 0.25);

			for (const [cc, r] of numLayout.dots) {
				drawDot(dc.ctx, VX + 3 + cc * 5.8, VY + 3 + r * 5.8, 2.1, WH, 0.82 + 0.18 * flash);
			}
			drawText(dc.ctx, 'dk', VX + (numLayout.w - 1) * 5.8 + 12, VY + 28, 12, DIM);
			drawText(dc.ctx, `${openTotal} açık`, VX + VW, VY + 28, 12, DIM, 400, 'right');

			const sy = VY + 64;
			const sx = VX + 4;
			const toRow = (v: number): number =>
				clamp(Math.round(((1.08 - v) / 1.5) * (ROWS - 1)), 0, ROWS - 1);

			for (let col = 0; col < COLS; col++) {
				const tp = Math.floor((t - col * DT) / SWEEP) * SWEEP + col * DT;
				const age = t - tp;
				let mn = 9;
				let mx = -9;
				for (let i = 0; i <= 8; i++) {
					const v = ecg(tp + (i * DT) / 8);
					mn = Math.min(mn, v);
					mx = Math.max(mx, v);
				}
				const r0 = toRow(mx);
				const r1 = toRow(mn);
				const glow = dc.reduce ? 0.8 : Math.exp(-age / 0.75);
				const head = dc.reduce ? 0 : Math.exp(-age / 0.12);

				for (let r = 0; r < ROWS; r++) {
					const X = sx + col * 8;
					const Y = sy + 4 + r * 8;
					if (r >= r0 && r <= r1) {
						drawDot(dc.ctx, X, Y, 2.7, OFF);
						drawDot(dc.ctx, X, Y, 2.7, dc.accent, 0.08 + 0.92 * glow);
						if (head > 0.02) drawDot(dc.ctx, X, Y, 2.7, '#ffffff', head * 0.65);
					} else {
						drawDot(dc.ctx, X, Y, 1.35, GRID);
					}
				}
			}

			drawText(dc.ctx, 'Bu hafta odak', VX, VY + 176, 12, DIM);
			drawText(dc.ctx, formatMinutes(weekSpent), VX + VW, VY + 176, 12, WH, 600, 'right');
		},
	};
}

// ---------------------------------------------------------------------------
// 4. Nearest Deadline Widget (`training` countdown + urgency bars)

function createDeadlineWidget(
	dc: DrawCtx,
	active: ContainerItem[],
	today: string,
): WidgetImpl {
	const tStart = performance.now() / 1000;
	const withDue = active
		.filter((p) => p.due !== undefined)
		.map((p) => ({ proj: p, diff: daysBetween(today, p.due!) }))
		.sort((a, b) => a.diff - b.diff);

	const nearest = withDue[0];
	const displayNum = nearest
		? nearest.diff < 0
			? `-${Math.min(99, Math.abs(nearest.diff))}`
			: String(Math.min(99, nearest.diff))
		: '--';
	const numLayout = layoutText(displayNum);
	const urgent = nearest !== undefined && nearest.diff <= 3;

	return {
		busy: (t) => (!dc.reduce && t - tStart < 1.5) || (urgent && !dc.reduce),
		draw: (t) => {
			drawHeader(
				dc.ctx,
				'Teslim',
				nearest ? (nearest.diff < 0 ? 'Gecikmiş' : 'En yakın') : 'Tarih yok',
			);

			const p = 6;
			for (const [c, r] of numLayout.dots) {
				drawDot(dc.ctx, VX + 3 + c * p, VY + 3 + r * p, 2.2, urgent ? dc.accent : WH);
			}
			drawText(
				dc.ctx,
				nearest ? (nearest.diff < 0 ? 'gün geçti' : 'gün kaldı') : '',
				VX + (numLayout.w - 1) * p + 12,
				VY + 29,
				12,
				DIM,
			);

			const colX = (k: number): number => VX + VW / 14 + (k * VW) / 7;
			for (let k = 0; k < 7; k++) {
				const entry = withDue[k];
				const isFirst = k === 0 && entry !== undefined;
				// Closer deadlines fill higher bars (max 9 dots)
				const level = entry
					? entry.diff <= 0
						? 9
						: clamp(Math.round(9 - (entry.diff / 30) * 7), 2, 9)
					: 0;

				for (let r = 0; r < 9; r++) {
					const X = colX(k);
					const Y = VY + 68 + (8 - r) * 11.5;

					if (isFirst) {
						drawDot(dc.ctx, X, Y, 3.2, OFF);
						if (r < level) {
							const onT = tStart + r * 0.06 * (dc.reduce ? 0 : 1);
							const a = clamp((t - onT) / 0.14);
							const s = 1 + 0.25 * (1 - easeOutCubic((t - onT) / 0.28));
							const pulse =
								urgent && !dc.reduce
									? 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 4 - r * 0.4))
									: 1;
							drawDot(dc.ctx, X, Y, 3.2 * s, dc.accent, a * pulse);
						}
					} else {
						drawDot(dc.ctx, X, Y, 3.2, r < level ? WH : OFF, r < level ? 0.8 : 1);
					}
				}

				const label = entry ? entry.proj.basename.slice(0, 1).toUpperCase() : '·';
				drawText(
					dc.ctx,
					label,
					colX(k),
					VY + 176,
					12,
					isFirst ? dc.accent : DIM,
					isFirst ? 600 : 400,
					'center',
				);
			}
		},
	};
}

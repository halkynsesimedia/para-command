import { formatMinutes } from '../../utils/format';
import {
	CH,
	clamp,
	DIM,
	drawDisc,
	drawDot,
	drawHeader,
	drawText,
	easeOutCubic,
	easeOutQuint,
	GRID,
	layoutText,
	mountWidget,
	OFF,
	truncateLabel,
	VW,
	VX,
	VY,
	WH,
	type DrawCtx,
	type WidgetImpl,
} from './dotCanvas';

export type AreaFilterMode = 'all' | 'active' | 'neglected' | 'implicit';

export interface AreaSummaryMetric {
	key: string;
	name: string;
	isImplicit: boolean;
	hasStandard: boolean;
	activeProjectCount: number;
	waitingProjectCount: number;
	openTaskCount: number;
	doneTaskCount: number;
	totalTaskCount: number;
	weekSpent: number;
	assetCount: number;
}

export interface AreaWidgetCallbacks {
	onCycleFilter: () => void;
	onOpenArea: (areaKey: string) => void;
}

/**
 * 4-card Canvas 2D Dot-Matrix telemetry strip for `AREAS.`:
 * 1. **Denge** — Active responsibility ratio (%) flip-disc + Canlı / İhmal / Örtük bars
 * 2. **Odak payı** — Weekly focus minutes across top 4 Areas (rising 4-column matrix)
 * 3. **Proje yükü** — Active projects & open tasks distribution across top 4 Areas
 * 4. **Standartlar** — Defined `standard:` counter + accumulated knowledge dot field
 */
export function renderAreaWidgetStrip(
	parent: HTMLElement,
	metrics: readonly AreaSummaryMetric[],
	unassignedActiveProjects: number,
	activeFilter: AreaFilterMode,
	callbacks: AreaWidgetCallbacks,
): void {
	const grid = parent.createDiv({
		cls: 'para-dot-grid',
		attr: { 'aria-label': 'Sorumluluk alanları özet widgetları' },
	});

	const realMetrics = metrics.filter((m) => !m.isImplicit);
	const implicitMetrics = metrics.filter((m) => m.isImplicit);
	const activeCount = metrics.filter((m) => m.activeProjectCount > 0).length;
	const neglectedCount = realMetrics.filter((m) => m.activeProjectCount === 0).length;
	const withStandardCount = realMetrics.filter((m) => m.hasStandard).length;
	const totalAssets = metrics.reduce((s, m) => s + m.assetCount, 0);

	// 1. Denge (Vitality % + status tracks)
	const balanceCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Tıkla: alan filtresini değiştir',
			'aria-label': `Alan dengesi: ${activeCount} canlı, ${neglectedCount} ihmal edilen`,
		},
	});
	balanceCard.addEventListener('click', () => callbacks.onCycleFilter());
	balanceCard.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') {
			evt.preventDefault();
			callbacks.onCycleFilter();
		}
	});
	mountWidget(balanceCard, (dc) =>
		createBalanceWidget(
			dc,
			metrics.length,
			activeCount,
			neglectedCount,
			implicitMetrics.length,
			activeFilter,
		),
	);

	// 2. Odak payı (Weekly focus minutes across top 4 areas)
	const bySpent = [...metrics]
		.sort((a, b) => b.weekSpent - a.weekSpent || b.openTaskCount - a.openTaskCount)
		.slice(0, 4);
	const totalWeekSpent = metrics.reduce((s, m) => s + m.weekSpent, 0);
	const focusCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Tıkla: ilgili alan komuta sayfasını aç',
			'aria-label': `Bu hafta alanlara ayrılan odak: ${formatMinutes(totalWeekSpent)}`,
		},
	});
	mountWidget(focusCard, (dc) =>
		createFocusShareWidget(dc, focusCard, bySpent, totalWeekSpent, callbacks.onOpenArea),
	);

	// 3. Proje yükü (Active project & open task spectrum)
	const byLoad = [...metrics]
		.sort(
			(a, b) =>
				b.activeProjectCount * 10 +
				b.openTaskCount -
				(a.activeProjectCount * 10 + a.openTaskCount),
		)
		.slice(0, 4);
	const totalLinkedActive = metrics.reduce((s, m) => s + m.activeProjectCount, 0);
	const loadCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Tıkla: en yoğun alanı aç',
			'aria-label': 'Alanlara göre proje ve görev yükü',
		},
	});
	loadCard.addEventListener('click', () => {
		const top = byLoad[0];
		if (top) callbacks.onOpenArea(top.key);
	});
	mountWidget(loadCard, (dc) =>
		createProjectLoadWidget(dc, byLoad, totalLinkedActive, unassignedActiveProjects),
	);

	// 4. Standartlar & Birikim (Standards defined + knowledge density)
	const stdCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			'aria-label': `Standart tanımlı alanlar: ${withStandardCount} / ${realMetrics.length}`,
		},
	});
	mountWidget(stdCard, (dc) =>
		createStandardsWidget(dc, withStandardCount, realMetrics.length, totalAssets),
	);
}

function createBalanceWidget(
	dc: DrawCtx,
	totalAreas: number,
	activeCount: number,
	neglectedCount: number,
	implicitCount: number,
	activeFilter: AreaFilterMode,
): WidgetImpl {
	const pct = totalAreas > 0 ? Math.round((activeCount / totalAreas) * 100) : 0;
	const glyph = layoutText(`${pct}%`);
	const t0 = performance.now() / 1000;

	const tracks: Array<{
		id: AreaFilterMode;
		label: string;
		count: number;
		color: string;
	}> = [
		{ id: 'active', label: 'Canlı', count: activeCount, color: '#22c55e' },
		{ id: 'neglected', label: 'İhmal', count: neglectedCount, color: dc.accent },
		{ id: 'implicit', label: 'Örtük', count: implicitCount, color: '#facc15' },
	];

	return {
		draw(t: number) {
			const filterLabel =
				activeFilter === 'all'
					? `${activeCount} / ${totalAreas} aktif`
					: `Filtre: ${tracks.find((tr) => tr.id === activeFilter)?.label ?? ''}`;
			drawHeader(dc.ctx, 'Denge', filterLabel);

			const step = 7.4;
			const cols = Math.max(glyph.w, 17);
			for (let r = 0; r < 7; r++) {
				for (let c = 0; c < cols; c++) {
					const lit = glyph.set.has(`${c},${r}`);
					const delay = c * 0.018 + r * 0.012;
					const local = dc.reduce ? 1 : clamp((t - t0 - delay) / 0.35);
					drawDisc(
						dc.ctx,
						VX + c * step + 3,
						VY + 4 + r * step,
						2.7,
						pct >= 60 ? '#22c55e' : pct > 0 ? WH : dc.accent,
						GRID,
						local < 1 && lit
							? { p: local, from: false, to: true }
							: { lit },
					);
				}
			}

			const trackDots = 16;
			const trackStart = VX + 58;
			const trackStep = (VW - 86) / Math.max(1, trackDots - 1);
			tracks.forEach((tr, idx) => {
				const y = 178 + idx * 27;
				const isCurrent = activeFilter === 'all' || activeFilter === tr.id;
				drawText(
					dc.ctx,
					tr.label,
					VX,
					y - 5,
					11,
					isCurrent ? WH : DIM,
					isCurrent ? 600 : 400,
				);

				const ratio = totalAreas > 0 ? tr.count / totalAreas : 0;
				const p = dc.reduce ? 1 : easeOutCubic((t - t0 - 0.15) / 0.7);
				const litCount =
					tr.count > 0 ? Math.max(1, Math.round(trackDots * ratio * p)) : 0;
				for (let i = 0; i < trackDots; i++) {
					const lit = i < litCount;
					drawDot(
						dc.ctx,
						trackStart + i * trackStep,
						y + 1,
						2.6,
						lit ? tr.color : OFF,
						isCurrent ? 1 : 0.3,
					);
				}
				drawText(
					dc.ctx,
					String(tr.count),
					VX + VW,
					y - 5,
					11,
					isCurrent ? WH : DIM,
					600,
					'right',
				);
			});

			drawText(dc.ctx, 'Sorumluluk nabzı', VX, 260, 10.5, DIM, 400);
			drawText(dc.ctx, `${totalAreas} alan`, VX + VW, 260, 10.5, WH, 600, 'right');
		},
		busy(t: number) {
			return !dc.reduce && t - t0 < 0.95;
		},
	};
}

function createFocusShareWidget(
	dc: DrawCtx,
	card: HTMLElement,
	topAreas: readonly AreaSummaryMetric[],
	totalWeekSpent: number,
	onOpenArea: (key: string) => void,
): WidgetImpl {
	const t0 = performance.now() / 1000;
	const colsPerBar = 4;
	const rows = 12;
	const step = 9.5;
	const barW = (colsPerBar - 1) * step;
	const gap = (VW - barW * 4) / 3;
	const baseY = 228;
	const maxVal = Math.max(
		1,
		...topAreas.map((a) => (totalWeekSpent > 0 ? a.weekSpent : a.openTaskCount)),
	);
	const colors = [dc.accent, WH, '#38bdf8', '#22c55e'];

	const hoveredIndex = (): number => {
		const h = dc.getHover();
		if (!h) return -1;
		const [hx, hy] = h;
		if (hy < VY - 8 || hy > CH - 12) return -1;
		for (let i = 0; i < topAreas.length; i++) {
			const x0 = VX + i * (barW + gap) - 8;
			if (hx >= x0 && hx <= x0 + barW + 16) return i;
		}
		return -1;
	};

	card.addEventListener('click', () => {
		const idx = hoveredIndex();
		const target = idx >= 0 ? topAreas[idx] : topAreas[0];
		if (target) onOpenArea(target.key);
	});

	return {
		draw(t: number) {
			const p = dc.reduce ? 1 : easeOutQuint((t - t0) / 0.85);
			const hi = hoveredIndex();
			const hovered = hi >= 0 ? topAreas[hi] : undefined;
			const sub = hovered
				? `${hovered.name} · ${formatMinutes(hovered.weekSpent)}`
				: totalWeekSpent > 0
					? `Bu hafta ${formatMinutes(totalWeekSpent)}`
					: 'Henüz odak kaydı yok';
			drawHeader(dc.ctx, 'Odak payı', sub);

			for (let i = 0; i < 4; i++) {
				const item = topAreas[i];
				const x0 = VX + i * (barW + gap);
				const metricVal = item
					? totalWeekSpent > 0
						? item.weekSpent
						: item.openTaskCount
					: 0;
				const ratio = metricVal > 0 ? Math.max(0.12, metricVal / maxVal) : 0;
				const litRows = Math.round(rows * ratio * p);
				const color = colors[i] ?? WH;

				for (let r = 0; r < rows; r++) {
					const cy = baseY - r * step;
					const lit = r < litRows;
					for (let c = 0; c < colsPerBar; c++) {
						drawDot(
							dc.ctx,
							x0 + c * step,
							cy,
							hi === i && lit ? 3.5 : 3.0,
							lit ? color : OFF,
						);
					}
				}

				if (item) {
					drawText(
						dc.ctx,
						totalWeekSpent > 0
							? item.weekSpent > 0
								? `${item.weekSpent}d`
								: '0d'
							: `${item.openTaskCount}g`,
						x0 + barW / 2,
						242,
						10.5,
						hi === i ? WH : DIM,
						600,
						'center',
					);
					drawText(
						dc.ctx,
						truncateLabel(item.name, 7),
						x0 + barW / 2,
						258,
						10.5,
						hi === i ? color : DIM,
						500,
						'center',
					);
				}
			}
		},
		busy(t: number) {
			return !dc.reduce && t - t0 < 0.9;
		},
	};
}

function createProjectLoadWidget(
	dc: DrawCtx,
	topAreas: readonly AreaSummaryMetric[],
	totalLinkedActive: number,
	unassignedActive: number,
): WidgetImpl {
	const t0 = performance.now() / 1000;
	const maxScore = Math.max(
		1,
		...topAreas.map((a) => a.activeProjectCount * 3 + a.openTaskCount),
	);

	return {
		draw(t: number) {
			drawHeader(
				dc.ctx,
				'Proje yükü',
				`${totalLinkedActive} bağlı aktif proje`,
			);

			if (topAreas.length === 0) {
				for (let r = 0; r < 5; r++) {
					for (let c = 0; c < 14; c++) {
						drawDot(dc.ctx, VX + c * (VW / 13), 120 + r * 24, 2.5, OFF);
					}
				}
				drawText(dc.ctx, 'Alan tanımlanmadı', VX, 260, 10.5, DIM, 400);
				return;
			}

			const p = dc.reduce ? 1 : easeOutQuint((t - t0) / 0.85);
			const dotsPerRow = 18;
			const stepX = VW / (dotsPerRow - 1);

			topAreas.forEach((area, idx) => {
				const y = VY + 12 + idx * 43;
				drawText(dc.ctx, truncateLabel(area.name, 14), VX, y, 11.5, WH, 600);
				drawText(
					dc.ctx,
					`${area.activeProjectCount}p · ${area.openTaskCount}g`,
					VX + VW,
					y,
					11,
					DIM,
					600,
					'right',
				);

				const score = area.activeProjectCount * 3 + area.openTaskCount;
				const lit =
					score > 0 ? Math.max(1, Math.round((score / maxScore) * dotsPerRow * p)) : 0;
				const color =
					area.activeProjectCount === 0
						? '#52525b'
						: idx === 0
							? dc.accent
							: idx === 1
								? WH
								: '#a1a1aa';

				for (let i = 0; i < dotsPerRow; i++) {
					drawDot(
						dc.ctx,
						VX + i * stepX,
						y + 22,
						i < lit ? 3.0 : 2.3,
						i < lit ? color : OFF,
					);
				}
			});

			drawText(
				dc.ctx,
				unassignedActive > 0
					? `${unassignedActive} alansız proje`
					: 'Tüm projeler alanlı',
				VX,
				260,
				10.5,
				unassignedActive > 0 ? '#facc15' : '#22c55e',
				500,
			);
		},
		busy(t: number) {
			return !dc.reduce && t - t0 < 0.9;
		},
	};
}

function createStandardsWidget(
	dc: DrawCtx,
	withStandardCount: number,
	realAreaCount: number,
	totalAssets: number,
): WidgetImpl {
	const glyph = layoutText(`${withStandardCount}/${realAreaCount}`);
	const t0 = performance.now() / 1000;
	const gridCols = 14;
	const gridRows = 5;
	const totalCells = gridCols * gridRows;

	return {
		draw(t: number) {
			drawHeader(
				dc.ctx,
				'Standartlar',
				realAreaCount > 0 && withStandardCount === realAreaCount
					? 'Tüm standartlar net'
					: `${Math.max(0, realAreaCount - withStandardCount)} standart eksik`,
			);

			const step = 7.2;
			for (let r = 0; r < 7; r++) {
				for (let c = 0; c < Math.max(glyph.w, 11); c++) {
					const lit = glyph.set.has(`${c},${r}`);
					drawDot(
						dc.ctx,
						VX + c * step + 3,
						VY + 4 + r * step,
						2.6,
						lit ? WH : GRID,
					);
				}
			}

			const p = dc.reduce ? 1 : easeOutQuint((t - t0) / 0.85);
			const litTarget = Math.min(totalCells, totalAssets * 3);
			const animatedLit = Math.round(litTarget * p);
			const sx = VW / (gridCols - 1);
			const sy = 15.5;
			const y0 = 172;
			const hover = dc.getHover();

			for (let r = 0; r < gridRows; r++) {
				for (let c = 0; c < gridCols; c++) {
					const idx = r * gridCols + c;
					const cx = VX + c * sx;
					const cy = y0 + r * sy;
					const lit = idx < animatedLit;
					let rad = lit ? 3.1 : 2.4;
					if (hover) {
						const dist = Math.hypot(hover[0] - cx, hover[1] - cy);
						if (dist < 34) rad += (1 - dist / 34) * 1.3;
					}
					drawDot(dc.ctx, cx, cy, rad, lit ? '#a78bfa' : OFF);
				}
			}

			drawText(dc.ctx, 'Alan bilgi birikimi', VX, 260, 10.5, DIM, 400);
			drawText(
				dc.ctx,
				`${totalAssets} kayıt`,
				VX + VW,
				260,
				10.5,
				WH,
				600,
				'right',
			);
		},
		busy(t: number) {
			return !dc.reduce && t - t0 < 0.9;
		},
	};
}

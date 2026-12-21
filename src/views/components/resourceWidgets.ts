import type { AttachmentItem, ContainerItem, DistillStage } from '../../types';
import { classifyAttachmentFormat } from '../../utils/format';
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

export type ResourceFormatFilter = 'all' | 'note' | 'doc' | 'image' | 'data';

export interface ResourceWidgetCallbacks {
	onPickFormat: (fmt: ResourceFormatFilter) => void;
	onCycleDistill: () => void;
	onPickArea: (area: string) => void;
}

/**
 * 4-card Canvas 2D Dot-Matrix telemetry strip for `RESOURCES.`:
 * 1. **Kütüphane** — Format mix (`Not`, `Belge`, `Görsel`, `Veri`) 4-column matrix
 * 2. **Damıtma** — CODE maturity % flip-disc + 3 horizontal stage tracks
 * 3. **Aktif etki** — Live project utilization counter + 12×5 signal matrix
 * 4. **Alan kapsamı** — Top Areas distribution dot-spectrum
 */
export function renderResourceWidgetStrip(
	parent: HTMLElement,
	notes: readonly ContainerItem[],
	files: readonly AttachmentItem[],
	usageMap: ReadonlyMap<string, number>,
	activeFormat: ResourceFormatFilter,
	activeDistill: DistillStage | 'all',
	callbacks: ResourceWidgetCallbacks,
): void {
	const grid = parent.createDiv({
		cls: 'para-dot-grid',
		attr: { 'aria-label': 'Kaynak kütüphanesi özet widgetları' },
	});

	let docCount = 0;
	let imgCount = 0;
	let dataCount = 0;
	for (const f of files) {
		const k = classifyAttachmentFormat(f.extension);
		if (k === 'doc') docCount++;
		else if (k === 'image') imgCount++;
		else dataCount++;
	}

	const coreCount = notes.filter((n) => n.distill === 'evergreen').length;
	const sumCount = notes.filter((n) => n.distill === 'summary').length;
	const rawCount = notes.filter((n) => (n.distill ?? 'raw') === 'raw').length;

	let usedNotes = 0;
	for (const n of notes) {
		if ((usageMap.get(n.path) ?? 0) > 0) usedNotes++;
	}
	let usedFiles = 0;
	for (const f of files) {
		if ((usageMap.get(f.path) ?? 0) > 0) usedFiles++;
	}

	// 1. Format distribution widget
	const fmtCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Tıkla: format filtresini değiştir',
			'aria-label': `Kütüphane dağılımı: ${notes.length} not, ${docCount} belge, ${imgCount} görsel, ${dataCount} veri`,
		},
	});
	mountWidget(fmtCard, (dc) =>
		createFormatMixWidget(
			dc,
			fmtCard,
			[
				{ id: 'note', label: 'Not', count: notes.length, color: WH },
				{ id: 'doc', label: 'Belge', count: docCount, color: dc.accent },
				{ id: 'image', label: 'Görsel', count: imgCount, color: '#38bdf8' },
				{ id: 'data', label: 'Veri', count: dataCount, color: '#facc15' },
			],
			activeFormat,
			callbacks.onPickFormat,
		),
	);

	// 2. Distill maturity widget
	const distillCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Tıkla: damıtma aşamaları arasında geçiş yap',
			'aria-label': 'Kaynak notları damıtma olgunluğu',
		},
	});
	distillCard.addEventListener('click', () => callbacks.onCycleDistill());
	distillCard.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') {
			evt.preventDefault();
			callbacks.onCycleDistill();
		}
	});
	mountWidget(distillCard, (dc) =>
		createDistillWidget(dc, notes.length, coreCount, sumCount, rawCount, activeDistill),
	);

	// 3. Project utilization widget
	const totalItems = notes.length + files.length;
	const usedTotal = usedNotes + usedFiles;
	const impactCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			'aria-label': `Aktif projelerde kullanılan kaynak sayısı: ${usedTotal}`,
		},
	});
	mountWidget(impactCard, (dc) =>
		createImpactWidget(dc, usedTotal, totalItems, usedNotes, usedFiles),
	);

	// 4. Area coverage widget
	const areaBuckets = new Map<string, number>();
	let unlinked = 0;
	for (const n of notes) {
		const a = n.areaLink?.trim();
		if (a) areaBuckets.set(a, (areaBuckets.get(a) ?? 0) + 1);
		else unlinked++;
	}
	for (const f of files) {
		const a = f.subpath?.split('/')[0]?.trim();
		if (a) areaBuckets.set(a, (areaBuckets.get(a) ?? 0) + 1);
		else unlinked++;
	}
	const topAreas = [...areaBuckets.entries()]
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.slice(0, 4);

	const areaCard = grid.createDiv({
		cls: 'para-dot-card',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Tıkla: en yoğun alana filtrele (veya tümüne dön)',
			'aria-label': 'Alanlara göre kaynak kapsamı',
		},
	});
	areaCard.addEventListener('click', () => {
		const first = topAreas[0]?.[0];
		if (first) callbacks.onPickArea(first);
	});
	mountWidget(areaCard, (dc) =>
		createAreaCoverageWidget(dc, topAreas, unlinked, areaBuckets.size),
	);
}

interface FormatBucket {
	id: Exclude<ResourceFormatFilter, 'all'>;
	label: string;
	count: number;
	color: string;
}

function createFormatMixWidget(
	dc: DrawCtx,
	card: HTMLElement,
	buckets: readonly FormatBucket[],
	activeFormat: ResourceFormatFilter,
	onPickFormat: (fmt: ResourceFormatFilter) => void,
): WidgetImpl {
	const total = buckets.reduce((s, b) => s + b.count, 0);
	const maxCount = Math.max(1, ...buckets.map((b) => b.count));
	const t0 = performance.now() / 1000;

	const colsPerBar = 4;
	const rows = 12;
	const step = 9.5;
	const barW = (colsPerBar - 1) * step;
	const gap = (VW - barW * 4) / 3;
	const baseY = 228;

	const hoveredIndex = (): number => {
		const h = dc.getHover();
		if (!h) return -1;
		const [hx, hy] = h;
		if (hy < VY - 8 || hy > CH - 12) return -1;
		for (let i = 0; i < 4; i++) {
			const x0 = VX + i * (barW + gap) - 8;
			if (hx >= x0 && hx <= x0 + barW + 16) return i;
		}
		return -1;
	};

	card.addEventListener('click', () => {
		const idx = hoveredIndex();
		if (idx >= 0) {
			const picked = buckets[idx]!.id;
			onPickFormat(activeFormat === picked ? 'all' : picked);
		} else {
			const order: ResourceFormatFilter[] = ['all', 'note', 'doc', 'image', 'data'];
			const next = order[(order.indexOf(activeFormat) + 1) % order.length]!;
			onPickFormat(next);
		}
	});

	return {
		draw(t: number) {
			const p = dc.reduce ? 1 : easeOutQuint((t - t0) / 0.85);
			const hi = hoveredIndex();
			const sub =
				hi >= 0
					? `${buckets[hi]!.count} ${buckets[hi]!.label.toLowerCase()}`
					: `${total} kayıt · 4 format`;
			drawHeader(dc.ctx, 'Kütüphane', sub);

			for (let i = 0; i < buckets.length; i++) {
				const b = buckets[i]!;
				const x0 = VX + i * (barW + gap);
				const ratio = b.count > 0 ? Math.max(0.12, b.count / maxCount) : 0;
				const litRows = Math.round(rows * ratio * p);
				const isFiltered = activeFormat !== 'all' && activeFormat !== b.id;
				const isHot = hi === i || activeFormat === b.id;

				for (let r = 0; r < rows; r++) {
					const cy = baseY - r * step;
					const lit = r < litRows;
					for (let c = 0; c < colsPerBar; c++) {
						const cx = x0 + c * step;
						drawDot(
							dc.ctx,
							cx,
							cy,
							isHot && lit ? 3.5 : 3.0,
							lit ? b.color : OFF,
							lit ? (isFiltered ? 0.3 : 0.95) : 1,
						);
					}
				}

				drawText(
					dc.ctx,
					String(b.count),
					x0 + barW / 2,
					242,
					11,
					isHot ? WH : DIM,
					600,
					'center',
				);
				drawText(
					dc.ctx,
					b.label,
					x0 + barW / 2,
					258,
					10.5,
					activeFormat === b.id ? b.color : DIM,
					activeFormat === b.id ? 700 : 500,
					'center',
				);
			}
		},
		busy(t: number) {
			return !dc.reduce && t - t0 < 0.9;
		},
	};
}

function createDistillWidget(
	dc: DrawCtx,
	noteCount: number,
	coreCount: number,
	sumCount: number,
	rawCount: number,
	activeDistill: DistillStage | 'all',
): WidgetImpl {
	const refined = coreCount + sumCount;
	const pct = noteCount > 0 ? Math.round((refined / noteCount) * 100) : 0;
	const glyph = layoutText(`${pct}%`);
	const t0 = performance.now() / 1000;

	const stages: Array<{ id: DistillStage; label: string; count: number; color: string }> = [
		{ id: 'evergreen', label: 'Çekirdek', count: coreCount, color: '#22c55e' },
		{ id: 'summary', label: 'Özet', count: sumCount, color: '#facc15' },
		{ id: 'raw', label: 'Ham', count: rawCount, color: '#71717a' },
	];

	return {
		draw(t: number) {
			const stageLabel =
				activeDistill === 'all'
					? `${refined} / ${noteCount} işlendi`
					: `Filtre: ${stages.find((s) => s.id === activeDistill)?.label ?? ''}`;
			drawHeader(dc.ctx, 'Damıtma', stageLabel);

			// Big 5x7 dot-matrix percentage
			const step = 7.4;
			const cols = Math.max(glyph.w, 17);
			for (let r = 0; r < 7; r++) {
				for (let c = 0; c < cols; c++) {
					const lit = glyph.set.has(`${c},${r}`);
					const delay = (c * 0.018 + r * 0.012);
					const local = dc.reduce ? 1 : clamp((t - t0 - delay) / 0.35);
					drawDisc(
						dc.ctx,
						VX + c * step + 3,
						VY + 4 + r * step,
						2.7,
						pct >= 50 ? WH : dc.accent,
						GRID,
						local < 1 && lit
							? { p: local, from: false, to: true }
							: { lit },
					);
				}
			}

			// 3 horizontal stage dot bars
			const trackDots = 16;
			const trackStart = VX + 64;
			const trackStep = (VW - 92) / Math.max(1, trackDots - 1);
			stages.forEach((st, idx) => {
				const y = 178 + idx * 27;
				const active = activeDistill === 'all' || activeDistill === st.id;
				drawText(dc.ctx, st.label, VX, y - 5, 11, active ? WH : DIM, active ? 600 : 400);

				const ratio = noteCount > 0 ? st.count / noteCount : 0;
				const p = dc.reduce ? 1 : easeOutCubic((t - t0 - 0.15) / 0.7);
				const litCount = st.count > 0 ? Math.max(1, Math.round(trackDots * ratio * p)) : 0;
				for (let i = 0; i < trackDots; i++) {
					const lit = i < litCount;
					drawDot(
						dc.ctx,
						trackStart + i * trackStep,
						y + 1,
						2.6,
						lit ? st.color : OFF,
						active ? 1 : 0.3,
					);
				}
				drawText(
					dc.ctx,
					String(st.count),
					VX + VW,
					y - 5,
					11,
					active ? WH : DIM,
					600,
					'right',
				);
			});

			drawText(dc.ctx, 'CODE olgunluğu', VX, 260, 10.5, DIM, 400);
			drawText(dc.ctx, `${noteCount} not`, VX + VW, 260, 10.5, WH, 600, 'right');
		},
		busy(t: number) {
			return !dc.reduce && t - t0 < 0.95;
		},
	};
}

function createImpactWidget(
	dc: DrawCtx,
	usedTotal: number,
	totalItems: number,
	usedNotes: number,
	usedFiles: number,
): WidgetImpl {
	const glyph = layoutText(String(usedTotal));
	const t0 = performance.now() / 1000;
	const gridCols = 14;
	const gridRows = 5;
	const totalCells = gridCols * gridRows;

	return {
		draw(t: number) {
			const ratio = totalItems > 0 ? usedTotal / totalItems : 0;
			const litCells =
				usedTotal > 0
					? Math.min(totalCells, Math.max(1, Math.round(ratio * totalCells)))
					: 0;
			drawHeader(
				dc.ctx,
				'Aktif etki',
				totalItems > 0
					? `%${Math.round(ratio * 100)} aktif projede`
					: 'Henüz kaynak yok',
			);

			const step = 7.4;
			for (let r = 0; r < 7; r++) {
				for (let c = 0; c < Math.max(glyph.w, 6); c++) {
					const lit = glyph.set.has(`${c},${r}`);
					drawDot(
						dc.ctx,
						VX + c * step + 3,
						VY + 4 + r * step,
						2.8,
						lit ? (usedTotal > 0 ? '#22c55e' : DIM) : GRID,
					);
				}
			}
			drawText(
				dc.ctx,
				'bağlı kaynak',
				VX + Math.max(glyph.w, 6) * step + 12,
				VY + 34,
				11.5,
				DIM,
				500,
			);

			// 14x5 utilization field
			const p = dc.reduce ? 1 : easeOutQuint((t - t0) / 0.85);
			const animatedLit = Math.round(litCells * p);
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
					let rad = lit ? 3.2 : 2.5;
					if (hover) {
						const dist = Math.hypot(hover[0] - cx, hover[1] - cy);
						if (dist < 34) rad += (1 - dist / 34) * 1.3;
					}
					drawDot(
						dc.ctx,
						cx,
						cy,
						rad,
						lit ? (idx < Math.round((usedFiles / Math.max(1, usedTotal)) * animatedLit) ? '#38bdf8' : '#22c55e') : OFF,
					);
				}
			}

			drawText(
				dc.ctx,
				`${usedNotes} not · ${usedFiles} dosya`,
				VX,
				260,
				10.5,
				DIM,
				400,
			);
			drawText(
				dc.ctx,
				`${usedTotal}/${totalItems}`,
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

function createAreaCoverageWidget(
	dc: DrawCtx,
	topAreas: ReadonlyArray<readonly [string, number]>,
	unlinkedCount: number,
	totalAreaCount: number,
): WidgetImpl {
	const t0 = performance.now() / 1000;
	const rows: Array<{ name: string; count: number; color: string }> = topAreas.map(
		([name, count], idx) => ({
			name,
			count,
			color: idx === 0 ? dc.accent : idx === 1 ? WH : '#a1a1aa',
		}),
	);
	if (rows.length < 4 && unlinkedCount > 0) {
		rows.push({ name: 'Alansız', count: unlinkedCount, color: '#52525b' });
	}
	const maxVal = Math.max(1, ...rows.map((r) => r.count));

	return {
		draw(t: number) {
			drawHeader(
				dc.ctx,
				'Alan kapsamı',
				totalAreaCount > 0 ? `${totalAreaCount} aktif alan` : 'Alan bağlanmadı',
			);

			if (rows.length === 0) {
				for (let r = 0; r < 5; r++) {
					for (let c = 0; c < 14; c++) {
						drawDot(dc.ctx, VX + c * (VW / 13), 120 + r * 24, 2.5, OFF);
					}
				}
				drawText(dc.ctx, 'Kaynakları alanlarla eşle', VX, 260, 10.5, DIM, 400);
				return;
			}

			const p = dc.reduce ? 1 : easeOutQuint((t - t0) / 0.85);
			const dotsPerRow = 18;
			const stepX = VW / (dotsPerRow - 1);

			rows.slice(0, 4).forEach((row, idx) => {
				const y = VY + 12 + idx * 43;
				drawText(dc.ctx, truncateLabel(row.name, 16), VX, y, 11.5, WH, 600);
				drawText(dc.ctx, String(row.count), VX + VW, y, 11.5, DIM, 600, 'right');

				const lit =
					row.count > 0
						? Math.max(1, Math.round((row.count / maxVal) * dotsPerRow * p))
						: 0;
				for (let i = 0; i < dotsPerRow; i++) {
					drawDot(
						dc.ctx,
						VX + i * stepX,
						y + 22,
						i < lit ? 3.0 : 2.3,
						i < lit ? row.color : OFF,
					);
				}
			});

			drawText(
				dc.ctx,
				unlinkedCount > 0 ? `${unlinkedCount} alansız kayıt` : 'Tümü alanlı',
				VX,
				260,
				10.5,
				unlinkedCount > 0 ? dc.accent : '#22c55e',
				500,
			);
		},
		busy(t: number) {
			return !dc.reduce && t - t0 < 0.9;
		},
	};
}

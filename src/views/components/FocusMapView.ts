import { setIcon } from 'obsidian';
import {
	buildFocusClusters,
	layoutClusters,
	type FocusCluster,
	type FocusGroupBy,
	type FocusRange,
} from '../../data/focusMap';
import type { ParaSnapshot } from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import { todayISO } from '../../utils/dates';
import { formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers } from '../../utils/openFile';
import { renderEmptyState, renderHero } from './hero';

export interface FocusMapState {
	range: FocusRange;
	groupBy: FocusGroupBy;
	selectedId: string | null;
}

/**
 * High-contrast topographic `ODAK.` map modeled on the reference video:
 * dot-matrix dark canvas, organic multi-ring contour peaks, solid white
 * active peak pill over crimson contours, bronze contours for inactive
 * peaks, and a razor-sharp hairline right-hand Inspector with Evidence
 * and Next Tasks.
 */
export function renderFocusMapView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	state: FocusMapState,
	onStateChange: (next: Partial<FocusMapState>) => void,
): void {
	const today = todayISO();
	const clusters = buildFocusClusters(snap, {
		range: state.range,
		groupBy: state.groupBy,
		today,
	});

	const totalEstimate = clusters.reduce((s, c) => s + c.estimate, 0);
	const totalSpent = clusters.reduce((s, c) => s + c.spent, 0);
	const totalPlanned = Math.max(totalEstimate, totalSpent);

	renderHero(parent, {
		heading: 'ODAK',
		metric: {
			value: formatMinutes(totalPlanned),
			caption: `planlanan · ${formatMinutes(totalSpent)} gerçekleşen`,
		},
		subtitle: `${clusters.filter((c) => c.weight > 0).length} / ${clusters.length} kümede süre kaydı var`,
	});

	renderToolbar(parent, state, onStateChange);

	if (clusters.length === 0) {
		renderEmptyState(parent, {
			title: 'Haritada gösterilecek proje yok',
			description:
				'Aktif bir proje ekleyip görevlere tahmini süre veya Pomodoro seansı eklediğinde eşyükselti halkaları burada belirir.',
			actionLabel: 'Projeleri aç',
			onAction: () => plugin.setActiveTab('projects'),
		});
		return;
	}

	const selected = clusters.find((c) => c.id === state.selectedId) ?? clusters[0]!;
	const positioned = layoutClusters(clusters, 680, 460);

	const grid = parent.createDiv({ cls: 'para-map-grid' });

	const stageWrap = grid.createDiv({ cls: 'para-map-stage-wrap' });
	const stage = stageWrap.createDiv({ cls: 'para-map-stage para-map-dots' });
	const svg = stage.createSvg('svg', {
		cls: 'para-map-svg',
		attr: {
			viewBox: '0 0 680 460',
			role: 'img',
			'aria-label': 'Topografik odak haritası',
		},
	});

	for (let nIdx = 0; nIdx < positioned.length; nIdx++) {
		const node = positioned[nIdx]!;
		const isSelected = node.cluster.id === selected.id;
		const ringCount = isSelected
			? Math.max(6, node.rings + 2)
			: node.cluster.weight > 0
				? Math.max(4, node.rings + 1)
				: 0;

		const group = svg.createSvg('g', { attr: { 'aria-hidden': 'true' } });
		for (let i = ringCount; i >= 1; i--) {
			const scale = 0.62 + (i / ringCount) * 0.96;
			const d = organicContourPath(
				node.cx,
				node.cy,
				node.rx * scale,
				node.ry * scale,
				nIdx * 1.7 + i * 0.31,
			);
			const stroke = isSelected
				? i <= 2
					? '#ff453a'
					: i <= 4
						? '#ff7a3d'
						: '#a85a2e'
				: '#9a6d3c';
			const opacity = isSelected
				? Math.max(0.24, 0.88 - i * 0.085)
				: Math.max(0.14, 0.56 * (0.45 + node.intensity * 0.55) - i * 0.055);
			group.createSvg('path', {
				attr: {
					d,
					fill: 'none',
					stroke,
					'stroke-width': isSelected ? '1.25' : '1.05',
					'stroke-opacity': opacity.toFixed(2),
				},
			});
		}
	}

	const overlay = stage.createDiv({ cls: 'para-map-nodes' });
	for (const node of positioned) {
		const isSelected = node.cluster.id === selected.id;
		const btn = overlay.createEl('button', {
			cls: isSelected
				? 'para-map-pill para-map-pill-active'
				: 'para-map-pill',
			attr: {
				type: 'button',
				'aria-pressed': isSelected ? 'true' : 'false',
				'aria-label': `${node.cluster.title}: ${formatMinutes(node.cluster.weight)}`,
			},
		});
		btn.setCssStyles({
			left: `${((node.cx / 680) * 100).toFixed(2)}%`,
			top: `${((node.cy / 460) * 100).toFixed(2)}%`,
		});

		const statLine = btn.createSpan({ cls: 'para-map-pill-stat' });
		const dot = statLine.createSpan({ cls: 'para-map-pill-dot' });
		dot.setCssStyles({
			backgroundColor: isSelected
				? '#ff5a1f'
				: node.cluster.spent > 0
					? '#f59e0b'
					: 'transparent',
			borderColor: isSelected
				? '#ff5a1f'
				: node.cluster.spent > 0
					? '#f59e0b'
					: '#71717a',
		});
		statLine.createSpan({ text: formatMinutes(node.cluster.weight) });
		btn.createSpan({
			cls: 'para-map-pill-title',
			text: truncateLabel(node.cluster.title, 26),
		});

		btn.addEventListener('click', () => {
			onStateChange({ selectedId: node.cluster.id });
		});
	}

	const footer = stageWrap.createDiv({ cls: 'para-map-footer' });
	footer.createSpan({
		cls: 'para-meta-text',
		text: `${clusters.filter((c) => c.weight > 0).length} / ${clusters.length} planlı · Toplam ${formatMinutes(totalPlanned)}`,
	});

	renderInspector(grid, plugin, selected, totalPlanned);
}

/** Generates a smooth closed organic topographic contour loop. */
function organicContourPath(
	cx: number,
	cy: number,
	rx: number,
	ry: number,
	seed: number,
): string {
	const pts = 28;
	const coords: Array<[number, number]> = [];
	for (let i = 0; i < pts; i++) {
		const a = (i / pts) * Math.PI * 2;
		const wobble =
			1 +
			0.11 * Math.sin(a * 2 + seed) +
			0.07 * Math.cos(a * 3 - seed * 0.8) +
			0.04 * Math.sin(a * 5 + seed * 1.4);
		coords.push([cx + Math.cos(a) * rx * wobble, cy + Math.sin(a) * ry * wobble]);
	}

	let d = '';
	for (let i = 0; i < pts; i++) {
		const p0 = coords[i]!;
		const p1 = coords[(i + 1) % pts]!;
		const mx = (p0[0] + p1[0]) / 2;
		const my = (p0[1] + p1[1]) / 2;
		if (i === 0) {
			const prev = coords[pts - 1]!;
			d += `M${((prev[0] + p0[0]) / 2).toFixed(1)},${((prev[1] + p0[1]) / 2).toFixed(1)}`;
		}
		d += ` Q${p0[0].toFixed(1)},${p0[1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
	}
	return `${d} Z`;
}

function renderToolbar(
	parent: HTMLElement,
	state: FocusMapState,
	onStateChange: (next: Partial<FocusMapState>) => void,
): void {
	const bar = parent.createDiv({ cls: 'para-subtabs-bar' });
	const rangesWrap = bar.createDiv({ cls: 'para-subtabs' });
	const ranges: Array<{ id: FocusRange; label: string }> = [
		{ id: 'week', label: 'Bu hafta' },
		{ id: 'month', label: 'Bu ay' },
		{ id: 'all', label: 'Tümü' },
	];
	for (const r of ranges) {
		const btn = rangesWrap.createEl('button', {
			cls: state.range === r.id ? 'para-subtab para-subtab-active' : 'para-subtab',
			text: r.label,
			attr: { type: 'button', 'aria-pressed': state.range === r.id ? 'true' : 'false' },
		});
		btn.addEventListener('click', () => onStateChange({ range: r.id }));
	}

	const groupWrap = bar.createDiv({ cls: 'para-preset-bar' });
	const groups: Array<{ id: FocusGroupBy; label: string }> = [
		{ id: 'project', label: 'Projeler' },
		{ id: 'area', label: 'Alanlar' },
	];
	for (const g of groups) {
		const btn = groupWrap.createEl('button', {
			cls:
				state.groupBy === g.id
					? 'para-preset-pill para-preset-pill-active'
					: 'para-preset-pill',
			text: g.label,
			attr: { type: 'button', 'aria-pressed': state.groupBy === g.id ? 'true' : 'false' },
		});
		btn.addEventListener('click', () =>
			onStateChange({ groupBy: g.id, selectedId: null }),
		);
	}
}

function renderInspector(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	cluster: FocusCluster,
	totalPlanned: number,
): void {
	const panel = parent.createDiv({ cls: 'para-inspector-clean' });
	const sharePct =
		totalPlanned > 0 ? Math.round((cluster.weight / totalPlanned) * 100) : 0;

	const head = panel.createDiv({ cls: 'para-inspector-head' });
	head.createDiv({
		cls: 'para-hero-eyebrow',
		text: cluster.groupBy === 'project' ? 'PROJE' : 'ALAN',
	});
	const titleRow = head.createDiv({ cls: 'para-inspector-title-row' });
	const titleBtn = titleRow.createEl('button', {
		cls: 'para-inspector-title-btn',
		text: cluster.title,
		attr: { type: 'button' },
	});
	titleBtn.addEventListener('click', () => {
		if (cluster.groupBy === 'project' && cluster.primaryProjectPath) {
			plugin.openProjectDetail(cluster.primaryProjectPath);
		} else {
			plugin.setActiveTab('projects');
		}
	});
	head.createDiv({
		cls: 'para-meta-text',
		text: `${formatMinutes(cluster.weight)} planlı · görünümün %${sharePct}'si · ${formatMinutes(cluster.spent)} odak`,
	});

	const evidence = cluster.tasks.filter((t) => t.status === 'done' || t.spent > 0);
	const evSection = panel.createDiv({ cls: 'para-inspector-block' });
	evSection.createDiv({
		cls: 'para-label',
		text: `Kanıt · ${evidence.length}`,
	});
	if (evidence.length === 0) {
		evSection.createDiv({
			cls: 'para-meta-text',
			text: 'Bu aralıkta henüz tamamlanan veya odaklanılan kayıt yok.',
		});
	} else {
		const list = evSection.createDiv({ cls: 'para-inspector-list' });
		for (const t of evidence.slice(0, 5)) {
			const row = list.createEl('button', {
				cls: 'para-ev-row',
				attr: { type: 'button', title: t.path },
			});
			const icon = row.createSpan({ cls: 'para-ev-icon' });
			setIcon(icon, t.status === 'done' ? 'check-square' : 'clock');
			const info = row.createSpan({ cls: 'para-ev-main' });
			info.createSpan({ cls: 'para-ev-title', text: t.basename });
			info.createSpan({
				cls: 'para-ev-meta',
				text: t.completed ?? t.scheduled ?? 'Planda',
			});
			row.createSpan({
				cls: 'para-ev-dur',
				text: formatMinutes(t.spent || t.estimate || 0),
			});
			bindOpenFileHandlers(row, plugin.app, t.path);
		}
	}

	const openTasks = cluster.tasks.filter((t) => t.status === 'todo' || t.status === 'doing');
	const nextSection = panel.createDiv({ cls: 'para-inspector-block' });
	nextSection.createDiv({
		cls: 'para-label',
		text: `Sonraki görevler · ${openTasks.length}`,
	});
	if (openTasks.length === 0) {
		nextSection.createDiv({
			cls: 'para-meta-text',
			text: 'Açık görev bulunmuyor.',
		});
	} else {
		const list = nextSection.createDiv({ cls: 'para-inspector-list' });
		for (const t of openTasks.slice(0, 4)) {
			const row = list.createDiv({ cls: 'para-next-row' });
			const ring = row.createSpan({
				cls: t.status === 'doing' ? 'para-next-ring para-next-ring-doing' : 'para-next-ring',
			});
			ring.setAttr('aria-hidden', 'true');
			const main = row.createEl('button', {
				cls: 'para-ev-main para-next-btn',
				attr: { type: 'button' },
			});
			main.createSpan({ cls: 'para-ev-title', text: t.basename });
			main.createSpan({
				cls: 'para-ev-meta',
				text: t.scheduled ? `Plan ${t.scheduled}` : 'Plansız',
			});
			bindOpenFileHandlers(main, plugin.app, t.path);
			const play = row.createEl('button', {
				cls: 'para-agenda-play',
				attr: { type: 'button', 'aria-label': 'Odaklan' },
			});
			setIcon(play, 'play');
			play.addEventListener('click', () => plugin.focusTask(t.path));
		}
	}

	if (cluster.nextTask) {
		const cta = panel.createEl('button', {
			cls: 'para-btn para-btn-crimson para-inspector-cta',
			attr: { type: 'button' },
		});
		const icon = cta.createSpan({ cls: 'para-btn-icon' });
		setIcon(icon, 'play');
		cta.createSpan({ text: 'Bu odakta başlat' });
		cta.addEventListener('click', () => plugin.focusTask(cluster.nextTask!.path));
	}
}

function truncateLabel(text: string, max: number): string {
	return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

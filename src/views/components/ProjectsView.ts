import { App, Notice, setIcon, TFile } from 'obsidian';
import {
	activeProjects,
	closedButNotArchived,
	nextTask,
	openTasksOf,
	projectProgress,
	projects,
	staleProjects,
	stuckProjects,
	tasksOf,
	wipState,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { ContainerItem } from '../../types';
import { CloseProjectModal } from '../../ui/CloseProjectModal';
import { NewProjectModal } from '../../ui/NewProjectModal';
import { todayISO } from '../../utils/dates';
import { formatDueBadge, formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers, openVaultFile } from '../../utils/openFile';
import { renderEmptyState, renderHero } from './hero';
import { renderKpiStrip } from './kpiStrip';
import { renderProjectWidgetStrip } from './projectWidgets';

/**
 * Renders the `PROJELER.` control screen with progress bars, next tasks,
 * due countdowns, stuck/stale flags, and WIP warnings.
 */
export function renderProjectsView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
): void {
	const settings = plugin.settings;
	const today = todayISO();
	const now = Date.now();
	const active = activeProjects(snap).sort(compareProjectsByUrgency);
	const waiting = projects(snap)
		.filter((p) => p.status === 'waiting')
		.sort((a, b) => a.basename.localeCompare(b.basename));
	const needsArchive = closedButNotArchived(snap);

	const wip = wipState(snap, { wipLimit: settings.wipLimit });
	const stuckSet = new Set(stuckProjects(snap).map((p) => p.path));
	const staleSet = new Set(
		staleProjects(snap, { now, staleDays: settings.staleDays }).map((p) => p.path),
	);

	renderHero(parent, {
		heading: 'PROJELER',
		subtitle: `${wip.active} / ${wip.limit} aktif · ${stuckSet.size} takılı · ${staleSet.size} eski (${settings.staleDays}+ gün)`,
		rightSlot: (side) => {
			const btn = side.createEl('button', {
				cls: 'para-btn para-btn-primary',
				attr: { type: 'button' },
			});
			const icon = btn.createSpan({ cls: 'para-btn-icon' });
			setIcon(icon, 'folder-plus');
			btn.createSpan({ text: 'Yeni proje' });
			btn.addEventListener('click', () => {
				new NewProjectModal(plugin.app, plugin, {
					onCreated: (file) => plugin.openProjectDetail(file.path),
				}).open();
			});
		},
	});

	// Bento 4-card KPI strip for Projects
	let sumDone = 0;
	let sumTotal = 0;
	for (const p of active) {
		const pr = projectProgress(snap, p.path);
		sumDone += pr.done;
		sumTotal += pr.total;
	}
	const overallRatio = sumTotal > 0 ? sumDone / sumTotal : 0;
	const overallPct = Math.round(overallRatio * 100);
	renderKpiStrip(parent, 'Projeler özet metrikleri', [
		{
			featured: true,
			icon: 'folder-kanban',
			label: 'Aktif / WIP',
			badge: wip.over ? 'Sınır aşıldı' : 'Dengede',
			badgeTone: wip.over ? 'warn' : 'ok',
			value: `${wip.active} / ${wip.limit}`,
			detail: waiting.length > 0 ? `${waiting.length} beklemede` : 'bekleyen yok',
			ratio: wip.limit > 0 ? Math.min(1, wip.active / wip.limit) : 0,
		},
		{
			icon: 'trending-up',
			label: 'Toplam ilerleme',
			badge: `${overallPct}% bitti`,
			badgeTone: overallPct >= 70 && sumTotal > 0 ? 'ok' : 'neutral',
			value: `${overallPct}%`,
			detail: `${sumDone} / ${sumTotal} görev`,
			ratio: overallRatio,
		},
		{
			icon: 'alert-circle',
			label: 'Takılı projeler',
			badge: stuckSet.size > 0 ? 'Görev ekle' : 'Temiz',
			badgeTone: stuckSet.size > 0 ? 'warn' : 'ok',
			value: String(stuckSet.size),
			detail: 'sonraki adımı eksik',
			ratio: active.length > 0 ? stuckSet.size / active.length : 0,
		},
		{
			icon: 'archive',
			label: 'Eski / arşivlik',
			badge: needsArchive.length > 0 ? `${needsArchive.length} kapanacak` : 'Güncel',
			badgeTone: staleSet.size > 0 || needsArchive.length > 0 ? 'warn' : 'ok',
			value: String(staleSet.size),
			detail: `${settings.staleDays}+ gün sessiz`,
			ratio: active.length > 0 ? staleSet.size / active.length : 0,
		},
	]);

	if (plugin.settings.showDotWidgets) {
		renderProjectWidgetStrip(parent, plugin, snap, today);
	}

	if (wip.over) {
		const banner = parent.createDiv({ cls: 'para-banner para-banner-warn' });
		const icon = banner.createSpan({ cls: 'para-btn-icon' });
		setIcon(icon, 'alert-triangle');
		banner.createSpan({
			text: `Aktif proje sınırı aşıldı (${wip.active}/${wip.limit}). Odaklanmak için bir projeyi beklemeye al veya kapat.`,
		});
	}

	if (active.length === 0 && waiting.length === 0 && needsArchive.length === 0) {
		renderEmptyState(parent, {
			title: 'Henüz proje yok',
			description:
				'Her aktif projenin bir sonucu (outcome) ve en az bir açık görevi olmalı. İlk projeni şimdi oluştur.',
			actionLabel: 'Yeni proje oluştur',
			onAction: () => {
				new NewProjectModal(plugin.app, plugin, {
					onCreated: (file) => plugin.openProjectDetail(file.path),
				}).open();
			},
		});
		return;
	}

	if (active.length > 0) {
		const group = parent.createDiv({ cls: 'para-group' });
		const head = group.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Aktif projeler' });
		head.createSpan({ cls: 'para-badge', text: String(active.length) });

		const grid = group.createDiv({ cls: 'para-project-grid' });
		for (const p of active) {
			renderProjectCard(grid, plugin, snap, p, {
				today,
				stuck: stuckSet.has(p.path),
				stale: staleSet.has(p.path),
			});
		}
	}

	if (waiting.length > 0) {
		const group = parent.createDiv({ cls: 'para-group' });
		const head = group.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Beklemede' });
		head.createSpan({ cls: 'para-badge', text: String(waiting.length) });

		const grid = group.createDiv({ cls: 'para-project-grid' });
		for (const p of waiting) {
			renderProjectCard(grid, plugin, snap, p, {
				today,
				stuck: false,
				stale: false,
			});
		}
	}

	if (needsArchive.length > 0) {
		const group = parent.createDiv({ cls: 'para-group' });
		const head = group.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Arşivlenmeyi bekleyenler' });
		head.createSpan({
			cls: 'para-badge para-badge-accent',
			text: String(needsArchive.length),
		});

		const list = group.createDiv({ cls: 'para-inbox-list' });
		for (const p of needsArchive) {
			renderPendingArchiveRow(list, plugin, snap, p);
		}
	}
}

function renderProjectCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	project: ContainerItem,
	flags: { today: string; stuck: boolean; stale: boolean },
): void {
	const progress = projectProgress(snap, project.path);
	const allTasks = tasksOf(snap, project.path);
	const totalSpent = allTasks.reduce((sum, t) => sum + t.spent, 0);
	const next = nextTask(snap, project.path);
	const openCount = openTasksOf(snap, project.path).length;
	const allDone = project.status === 'active' && progress.total > 0 && openCount === 0;
	const due = project.due ? formatDueBadge(project.due, flags.today) : null;
	const pct = Math.round(progress.ratio * 100);

	const tone = allDone
		? 'ok'
		: (flags.stuck || Boolean(due?.urgent)) && project.status === 'active'
			? 'accent'
			: project.status === 'waiting'
				? 'muted'
				: 'gold';

	const cardCls = [
		'para-project-card',
		'para-score-card',
		flags.stuck && !allDone ? 'para-project-card-stuck' : '',
		flags.stale ? 'para-project-card-stale' : '',
	]
		.filter(Boolean)
		.join(' ');
	const card = parent.createDiv({ cls: cardCls });

	// Header: project title + Area chip
	const head = card.createDiv({ cls: 'para-score-head' });
	const titleBtn = head.createEl('button', {
		cls: 'para-project-card-title',
		text: project.basename,
		attr: { type: 'button', title: 'Proje detayı (Ctrl+Tık: notu aç)' },
	});
	titleBtn.addEventListener('click', (evt) => {
		if (evt.metaKey || evt.ctrlKey) {
			void openVaultFile(plugin.app, project.path, evt);
			return;
		}
		plugin.openProjectDetail(project.path);
	});
	if (project.areaLink) {
		head.createSpan({ cls: 'para-chip', text: project.areaLink });
	}

	// Split body (inspired by reference Athletic Score card)
	const split = card.createDiv({ cls: 'para-score-split' });

	// Left: big tabular % + 10x6 bottom-to-top dot-matrix grid
	const left = split.createDiv({ cls: 'para-score-left' });
	left.createDiv({ cls: 'para-score-eyebrow', text: 'TAMAMLANMA' });
	const valRow = left.createDiv({ cls: 'para-score-num-row' });
	valRow.createSpan({ cls: 'para-score-num', text: String(pct) });
	valRow.createSpan({ cls: 'para-score-pct', text: '%' });

	const DOT_COLS = 10;
	const DOT_ROWS = 6;
	const TOTAL_DOTS = DOT_COLS * DOT_ROWS;
	const litCount = Math.round(progress.ratio * TOTAL_DOTS);

	const matrix = left.createDiv({
		cls: `para-score-matrix para-score-tone-${tone}`,
		attr: {
			role: 'img',
			'aria-label': `${progress.done} / ${progress.total} görev tamamlandı (%${pct})`,
			title: `${progress.done} / ${progress.total} görev (%${pct})`,
		},
	});
	// Fill bottom-to-top, left-to-right (just like the reference image!)
	for (let r = 0; r < DOT_ROWS; r++) {
		const rowFromBottom = DOT_ROWS - 1 - r;
		for (let c = 0; c < DOT_COLS; c++) {
			const idx = rowFromBottom * DOT_COLS + c;
			matrix.createSpan({
				cls: idx < litCount ? 'para-score-dot para-score-dot-on' : 'para-score-dot',
			});
		}
	}

	// Right: 4 hairline metric rows with tinted circular icons
	const right = split.createDiv({ cls: 'para-score-rows' });
	addScoreRow(right, 'check-square', 'amber', 'GÖREV', `${progress.done} / ${progress.total}`);
	addScoreRow(right, 'timer', 'emerald', 'ODAK', totalSpent > 0 ? formatMinutes(totalSpent) : '0 dk');
	addScoreRow(
		right,
		'calendar',
		due?.urgent ? 'crimson' : 'violet',
		'TESLİM',
		due ? due.text : 'Tarih yok',
	);
	const statusText = allDone
		? 'Tamamlandı'
		: flags.stuck
			? 'Takılı'
			: flags.stale
				? `${plugin.settings.staleDays}g sessiz`
				: project.status === 'waiting'
					? 'Beklemede'
					: 'Aktif';
	addScoreRow(
		right,
		'activity',
		allDone ? 'emerald' : flags.stuck ? 'crimson' : 'sky',
		'DURUM',
		statusText,
	);

	// Next task or stuck callout
	const nextRow = card.createDiv({ cls: 'para-project-next para-score-next' });
	if (next) {
		const label = nextRow.createSpan({ cls: 'para-project-next-label', text: 'Sonraki:' });
		label.setAttr('aria-hidden', 'true');
		const nextTitle = nextRow.createEl('button', {
			cls: 'para-project-next-title',
			text: next.basename,
			attr: { type: 'button', title: 'Görevi aç (Ctrl+Alt+Tık: yan bölme)' },
		});
		bindOpenFileHandlers(nextTitle, plugin.app, next.path);
	} else if (project.legacyNextAction) {
		nextRow.createSpan({
			cls: 'para-meta-text',
			text: `Eski next_action: ${project.legacyNextAction}`,
		});
	} else if (allDone) {
		nextRow.createSpan({
			cls: 'para-meta-text',
			text: 'Projeyi kapatıp arşive taşıyabilirsin.',
		});
	} else {
		nextRow.createSpan({
			cls: 'para-project-next-empty',
			text: 'Açık görev tanımlanmamış.',
		});
	}

	// Actions: safe actions on the left, destructive/closing actions pushed to far right
	const actions = card.createDiv({ cls: 'para-inbox-actions para-card-actions-split' });
	const leftActions = actions.createDiv({ cls: 'para-inbox-actions' });
	const rightActions = actions.createDiv({ cls: 'para-inbox-actions para-action-end' });

	const detailBtn = leftActions.createEl('button', {
		cls: flags.stuck && !allDone ? 'para-btn para-btn-sm para-btn-primary' : 'para-btn para-btn-sm',
		text: flags.stuck && !allDone ? '+ Görev ekle' : 'Detay',
		attr: { type: 'button' },
	});
	detailBtn.addEventListener('click', () => plugin.openProjectDetail(project.path));

	const noteBtn = leftActions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Not',
		attr: { type: 'button' },
	});
	bindOpenFileHandlers(noteBtn, plugin.app, project.path);

	if (flags.stale) {
		const keepBtn = leftActions.createEl('button', {
			cls: 'para-btn para-btn-sm',
			text: 'Devam',
			attr: { type: 'button' },
		});
		keepBtn.addEventListener('click', () => {
			const file = getFile(plugin.app, project.path);
			if (!file) return;
			void plugin.actions.patch(file, { status: 'active', reviewed: flags.today }).then(() => {
				new Notice(`Devam ediliyor: ${project.basename}`);
			});
		});

		const waitBtn = rightActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Beklet',
			attr: { type: 'button' },
		});
		waitBtn.addEventListener('click', () => {
			const file = getFile(plugin.app, project.path);
			if (!file) return;
			void plugin.actions.setProjectStatus(file, 'waiting').then(() => {
				new Notice(`Beklemeye alındı: ${project.basename}`);
			});
		});

		const archiveBtn = rightActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Arşivle',
			attr: { type: 'button' },
		});
		archiveBtn.addEventListener('click', () => {
			new CloseProjectModal(plugin.app, plugin, project, openCount).open();
		});
	}

	if (project.status === 'waiting') {
		const resumeBtn = leftActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Aktifleştir',
			attr: { type: 'button' },
		});
		resumeBtn.addEventListener('click', () => {
			const file = getFile(plugin.app, project.path);
			if (!file) return;
			void plugin.actions.setProjectStatus(file, 'active').then(() => {
				new Notice(`Aktifleştirildi: ${project.basename}`);
			});
		});
	}

	if (allDone) {
		const closeBtn = rightActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Projeyi kapat',
			attr: { type: 'button' },
		});
		closeBtn.addEventListener('click', () => {
			new CloseProjectModal(plugin.app, plugin, project, openCount).open();
		});
	}
}

function renderPendingArchiveRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	project: ContainerItem,
): void {
	const row = parent.createDiv({ cls: 'para-inbox-card' });
	const head = row.createDiv({ cls: 'para-inbox-head' });
	head.createSpan({ cls: 'para-card-title', text: project.basename });

	const actions = head.createDiv({ cls: 'para-inbox-actions' });
	const btn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-primary',
		text: 'Arşive taşı',
		attr: { type: 'button' },
	});
	btn.addEventListener('click', () => {
		new CloseProjectModal(
			plugin.app,
			plugin,
			project,
			openTasksOf(snap, project.path).length,
		).open();
	});
}

function addScoreRow(
	parent: HTMLElement,
	iconName: string,
	tint: 'amber' | 'emerald' | 'violet' | 'sky' | 'crimson',
	label: string,
	value: string,
): void {
	const row = parent.createDiv({ cls: 'para-score-row' });
	const badge = row.createSpan({ cls: `para-score-icon para-score-icon-${tint}` });
	setIcon(badge, iconName);
	row.createSpan({ cls: 'para-score-row-label', text: label });
	row.createSpan({ cls: 'para-score-row-val', text: value });
}

function compareProjectsByUrgency(a: ContainerItem, b: ContainerItem): number {
	const da = a.due ?? '9999-99-99';
	const db = b.due ?? '9999-99-99';
	if (da !== db) return da < db ? -1 : 1;
	return a.basename.localeCompare(b.basename);
}

function getFile(app: App, path: string): TFile | null {
	const f = app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) return f;
	new Notice('Dosya bulunamadı.');
	return null;
}

import { Notice, setIcon, TFile } from 'obsidian';
import { dateBoundsForRange } from '../../data/focusMap';
import {
	activeProjects,
	areas,
	implicitAreaNames,
	inboxCount,
	nextTask,
	openTasksOf,
	projectsInArea,
	resourcesInArea,
	spentInProjects,
	staleProjects,
	stuckProjects,
	tasksForDay,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import { CloseProjectModal } from '../../ui/CloseProjectModal';
import { NewProjectModal } from '../../ui/NewProjectModal';
import { addDays, todayISO, weekDaysOf } from '../../utils/dates';
import { formatMinutes } from '../../utils/format';
import { renderEmptyState, renderHero } from './hero';

const STEPS = [
	'Inbox sıfırla',
	'Takılı projeler',
	'Eski projeler',
	'İhmal edilen alanlar',
	'Gelecek hafta',
] as const;

/**
 * Guided 4-step weekly review wizard (roadmap section 4 & M8):
 * 1. Clear Inbox
 * 2. Unblock stuck projects
 * 3. Decide on stale projects (Devam / Beklet / Arşivle)
 * 4. Plan the upcoming week and mark review complete
 */
export function renderReviewView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	step: number,
	onStepChange: (nextStep: number) => void,
	onComplete: () => void,
	onBack: () => void,
): void {
	const today = todayISO();
	const current = Math.max(0, Math.min(STEPS.length - 1, step));

	const topBar = parent.createDiv({ cls: 'para-detail-topbar' });
	const backBtn = topBar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button' },
	});
	const backIcon = backBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(backIcon, 'arrow-left');
	backBtn.createSpan({ text: 'Geri' });
	backBtn.addEventListener('click', onBack);

	renderHero(parent, {
		heading: 'GÖZDEN GEÇİR',
		subtitle: `Haftalık değerlendirme · Adım ${current + 1} / ${STEPS.length}`,
	});

	// Stepper bar
	const stepper = parent.createDiv({ cls: 'para-stepper' });
	STEPS.forEach((label, idx) => {
		const btn = stepper.createEl('button', {
			cls:
				idx === current
					? 'para-step para-step-active'
					: idx < current
						? 'para-step para-step-done'
						: 'para-step',
			attr: { type: 'button' },
		});
		btn.createSpan({ cls: 'para-step-num', text: String(idx + 1) });
		btn.createSpan({ cls: 'para-step-label', text: label });
		btn.addEventListener('click', () => onStepChange(idx));
	});

	const panel = parent.createDiv({ cls: 'para-review-panel' });
	switch (current) {
		case 0:
			renderInboxStep(panel, plugin, snap);
			break;
		case 1:
			renderStuckStep(panel, plugin, snap);
			break;
		case 2:
			renderStaleStep(panel, plugin, snap, today);
			break;
		case 3:
			renderNeglectedAreasStep(panel, plugin, snap, today);
			break;
		case 4:
			renderPlanWeekStep(panel, plugin, snap, today);
			break;
	}

	// Footer navigation
	const nav = parent.createDiv({ cls: 'para-review-nav' });
	const prevBtn = nav.createEl('button', {
		cls: 'para-btn para-btn-ghost',
		text: 'Önceki adım',
		attr: { type: 'button' },
	});
	prevBtn.disabled = current === 0;
	prevBtn.addEventListener('click', () => onStepChange(current - 1));

	if (current < STEPS.length - 1) {
		const nextBtn = nav.createEl('button', {
			cls: 'para-btn para-btn-primary',
			text: 'Sonraki adım',
			attr: { type: 'button' },
		});
		nextBtn.addEventListener('click', () => onStepChange(current + 1));
	} else {
		const finishBtn = nav.createEl('button', {
			cls: 'para-btn para-btn-primary',
			text: 'Gözden geçirmeyi tamamla',
			attr: { type: 'button' },
		});
		finishBtn.addEventListener('click', onComplete);
	}
}

function renderInboxStep(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
): void {
	const count = inboxCount(snap);
	if (count === 0) {
		renderEmptyState(parent, {
			title: 'Inbox tamamen temiz',
			description: 'Karar bekleyen not veya projesiz görev kalmamış. Bir sonraki adıma geçebilirsin.',
		});
		return;
	}
	renderEmptyState(parent, {
		title: `${count} kayıt triyaj bekliyor`,
		description: 'Haftalık planlamadan önce Inbox\'taki fikirleri göreve, projeye, kaynağa veya arşive dönüştür.',
		actionLabel: 'Inbox ekranını aç',
		onAction: () => plugin.setActiveTab('inbox'),
	});
}

function renderStuckStep(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
): void {
	const stuck = stuckProjects(snap);
	if (stuck.length === 0) {
		renderEmptyState(parent, {
			title: 'Takılı proje yok',
			description: 'Her aktif projenin en az bir açık sonraki görevi bulunuyor.',
		});
		return;
	}

	const list = parent.createDiv({ cls: 'para-inbox-list' });
	for (const project of stuck) {
		const card = list.createDiv({ cls: 'para-inbox-card para-card-alert' });
		const row = card.createDiv({ cls: 'para-inbox-head' });
		row.createSpan({ cls: 'para-card-title', text: project.basename });

		const actions = row.createDiv({ cls: 'para-inbox-actions' });
		const addBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			attr: { type: 'button' },
		});
		const plusIcon = addBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(plusIcon, 'plus');
		addBtn.createSpan({ text: 'Görev ekle' });
		addBtn.addEventListener('click', () => plugin.openProjectDetail(project.path));

		const closeBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Arşivle',
			attr: { type: 'button' },
		});
		closeBtn.addEventListener('click', () => {
			new CloseProjectModal(plugin.app, plugin, project, 0).open();
		});
	}
}

function renderStaleStep(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	today: string,
): void {
	const stale = staleProjects(snap, {
		now: Date.now(),
		staleDays: plugin.settings.staleDays,
	});
	if (stale.length === 0) {
		renderEmptyState(parent, {
			title: 'Eski proje yok',
			description: `Son ${plugin.settings.staleDays} gün içinde tüm aktif projeler güncel tutulmuş.`,
		});
		return;
	}

	const list = parent.createDiv({ cls: 'para-inbox-list' });
	for (const project of stale) {
		const card = list.createDiv({ cls: 'para-inbox-card' });
		const row = card.createDiv({ cls: 'para-inbox-head' });
		row.createSpan({ cls: 'para-card-title', text: project.basename });

		const actions = row.createDiv({ cls: 'para-inbox-actions' });
		const keepBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm',
			text: 'Devam',
			attr: { type: 'button' },
		});
		keepBtn.addEventListener('click', () => {
			const f = plugin.app.vault.getAbstractFileByPath(project.path);
			if (!(f instanceof TFile)) return;
			void plugin.actions.patch(f, { status: 'active', reviewed: today }).then(() => {
				new Notice(`Devam ediliyor: ${project.basename}`);
			});
		});

		const waitBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Beklet',
			attr: { type: 'button' },
		});
		waitBtn.addEventListener('click', () => {
			const f = plugin.app.vault.getAbstractFileByPath(project.path);
			if (!(f instanceof TFile)) return;
			void plugin.actions.setProjectStatus(f, 'waiting').then(() => {
				new Notice(`Beklemeye alındı: ${project.basename}`);
			});
		});

		const archiveBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Arşivle',
			attr: { type: 'button' },
		});
		archiveBtn.addEventListener('click', () => {
			new CloseProjectModal(
				plugin.app,
				plugin,
				project,
				openTasksOf(snap, project.path).length,
			).open();
		});
	}
}

function renderNeglectedAreasStep(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	today: string,
): void {
	const weekBounds = dateBoundsForRange('week', today);
	const allEntries: Array<{ key: string; name: string; standard?: string; path?: string }> = [
		...areas(snap).map((a) => ({
			key: a.path,
			name: a.basename,
			standard: a.standard,
			path: a.path,
		})),
		...implicitAreaNames(snap).map((name) => ({
			key: `implicit:${name}`,
			name,
		})),
	];

	const neglected = allEntries
		.map((entry) => {
			const projs = projectsInArea(snap, { path: entry.path, name: entry.name }, false);
			const activeCount = projs.filter((p) => p.status === 'active').length;
			const resCount = resourcesInArea(snap, { path: entry.path, name: entry.name }).length;
			const weekSpent = spentInProjects(
				snap,
				projs.map((p) => p.path),
				weekBounds,
			);
			return { ...entry, activeCount, resCount, weekSpent };
		})
		.filter((e) => e.activeCount === 0 || e.weekSpent === 0);

	if (allEntries.length === 0) {
		renderEmptyState(parent, {
			title: 'Henüz alan tanımlı değil',
			description: 'Areas ekranından sorumluluk alanlarını (Sağlık, Finans, İş vb.) ekleyerek dengeyi takip edebilirsin.',
			actionLabel: 'Areas ekranını aç',
			onAction: () => plugin.setActiveTab('areas'),
		});
		return;
	}

	if (neglected.length === 0) {
		renderEmptyState(parent, {
			title: 'Tüm alanlar dengede',
			description: 'Her sorumluluk alanında en az bir aktif proje ve bu hafta kaydedilmiş odak süresi var.',
		});
		return;
	}

	const list = parent.createDiv({ cls: 'para-inbox-list' });
	for (const area of neglected) {
		const card = list.createDiv({ cls: 'para-inbox-card' });
		const row = card.createDiv({ cls: 'para-inbox-head' });
		const info = row.createDiv({ cls: 'para-para-main' });
		info.createSpan({ cls: 'para-card-title', text: area.name });
		const reason = [
			area.activeCount === 0 ? 'Aktif proje yok' : `${area.activeCount} aktif proje`,
			area.weekSpent === 0 ? 'Bu hafta odak yok' : `Bu hafta ${formatMinutes(area.weekSpent)}`,
			area.resCount > 0 ? `${area.resCount} kaynak` : undefined,
		]
			.filter(Boolean)
			.join(' · ');
		info.createDiv({ cls: 'para-meta-text', text: reason });
		if (area.standard) {
			card.createDiv({ cls: 'para-inbox-excerpt', text: area.standard });
		}

		const actions = row.createDiv({ cls: 'para-inbox-actions' });
		const startBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Proje başlat',
			attr: { type: 'button' },
		});
		startBtn.addEventListener('click', () => {
			new NewProjectModal(plugin.app, plugin, {
				initialArea: area.name,
				onCreated: (file) => plugin.openProjectDetail(file.path),
			}).open();
		});
		const openBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Alanı aç',
			attr: { type: 'button' },
		});
		openBtn.addEventListener('click', () => plugin.openAreaDetail(area.key));
	}
}

function renderPlanWeekStep(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	today: string,
): void {
	const tomorrow = addDays(today, 1);
	const week = weekDaysOf(today);
	const plannedTotal = week.reduce(
		(sum, day) => sum + tasksForDay(snap, day.iso, today).length,
		0,
	);

	const summary = parent.createDiv({ cls: 'para-card para-review-summary' });
	summary.createDiv({
		cls: 'para-stat-value',
		text: `${plannedTotal} planlı görev`,
	});
	summary.createDiv({
		cls: 'para-meta-text',
		text: `${week[0]?.iso ?? today} — ${week[6]?.iso ?? today} haftası`,
	});

	const candidates = activeProjects(snap)
		.map((p) => ({ project: p, task: nextTask(snap, p.path) }))
		.filter((entry): entry is { project: typeof entry.project; task: NonNullable<typeof entry.task> } => entry.task !== undefined);

	if (candidates.length === 0) {
		renderEmptyState(parent, {
			title: 'Planlanacak açık görev yok',
			description: 'İstersen projeler ekranından yeni görev ekleyip gözden geçirmeyi bitirebilirsin.',
		});
		return;
	}

	const group = parent.createDiv({ cls: 'para-group' });
	group.createDiv({ cls: 'para-label', text: 'Önerilen sonraki görevler' });
	const list = group.createDiv({ cls: 'para-plan-list' });

	for (const { project, task } of candidates.slice(0, 6)) {
		const item = list.createDiv({ cls: 'para-plan-item' });
		const main = item.createDiv({ cls: 'para-task-main' });
		main.createDiv({ cls: 'para-plan-task-name', text: task.basename });
		const meta = main.createDiv({ cls: 'para-task-meta' });
		meta.createSpan({ cls: 'para-chip', text: project.basename });
		if (task.scheduled) {
			meta.createSpan({ cls: 'para-meta-text', text: `Plan: ${task.scheduled}` });
		}

		const actions = item.createDiv({ cls: 'para-task-actions' });
		const todayBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Bugüne al',
			attr: { type: 'button' },
		});
		todayBtn.addEventListener('click', () => {
			const f = plugin.app.vault.getAbstractFileByPath(task.path);
			if (!(f instanceof TFile)) return;
			void plugin.actions.scheduleTask(f, today);
		});

		const tmrBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Yarına al',
			attr: { type: 'button' },
		});
		tmrBtn.addEventListener('click', () => {
			const f = plugin.app.vault.getAbstractFileByPath(task.path);
			if (!(f instanceof TFile)) return;
			void plugin.actions.scheduleTask(f, tomorrow);
		});
	}
}

import { App, Notice, setIcon, TFile } from 'obsidian';
import {
	activeProjects,
	completedOnDay,
	inboxCount,
	itemsWithSchemaIssues,
	nextTask,
	overdueTasks,
	placementIssues,
	projectOf,
	stuckProjects,
	subtaskProgress,
	tasksForDay,
	wipState,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { TaskItem } from '../../types';
import { showTaskContextMenu } from '../../ui/taskMenu';
import { TaskQuickEditModal } from '../../ui/TaskQuickEditModal';
import {
	addDays,
	dayHeadingLabel,
	todayISO,
} from '../../utils/dates';
import { formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers } from '../../utils/openFile';
import { RECURRENCE_LABELS } from '../../utils/recurrence';
import { renderCaptureBar } from './captureBar';
import { renderHeroClockWidget } from './clockWidget';
import { renderDotWidgetStrip } from './dotWidgets';
import { renderHero } from './hero';
import {
	renderNextFocusCard,
	renderPriorityTableCard,
	renderProjectProgressCard,
	renderTodayKpiStrip,
} from './todayBento';
import { renderVerticalWeekStrip } from './weekStrip';

export type TodaySubTab = 'agenda' | 'done' | 'attention';

/**
 * High-contrast `BUGÜN.` screen modeled on the reference video's `TODAY.`:
 * kinetic crimson ribbon wave, `< / >` week strip with white active pill,
 * underline sub-tabs, flat hairline agenda rows with crimson Focus button,
 * and floating bottom capture bar.
 */
export function renderTodayView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	selectedDay: string,
	subTab: TodaySubTab,
	onSelectDay: (iso: string) => void,
	onSubTab: (tab: TodaySubTab) => void,
): void {
	const today = todayISO();
	const isToday = selectedDay === today;
	const dayTasks = tasksForDay(snap, selectedDay, today);
	const doneTasks = completedOnDay(snap, selectedDay);
	const overdue = isToday ? overdueTasks(snap, today) : [];
	const remainingMinutes = dayTasks.reduce((sum, t) => sum + (t.estimate ?? 25), 0);

	const attentionCount = getAttentionPills(plugin, snap, today).length;

	const plannedHours: number[] = [];
	for (const t of [...dayTasks, ...doneTasks]) {
		if (!t.time) continue;
		const m = /^(\d{1,2}):\d{2}$/.exec(t.time.trim());
		if (m) plannedHours.push(Number(m[1]));
	}

	renderHero(parent, {
		heading: dayHeadingLabel(selectedDay, today),
		subtitle: [
			`${doneTasks.length} / ${doneTasks.length + dayTasks.length} tamamlandı`,
			dayTasks.length > 0 ? `${formatMinutes(remainingMinutes)} kaldı` : 'Açık plan yok',
			overdue.length > 0 ? `${overdue.length} gecikmiş` : undefined,
		]
			.filter(Boolean)
			.join(' · '),
		rightSlot: (side) => {
			renderHeroClockWidget(side, {
				plannedHours,
				onClick: () => plugin.setActiveTab('timer'),
			});
		},
	});

	// 1. Top 4-card KPI strip (scannable real PARA metrics)
	renderTodayKpiStrip(parent, plugin, snap, selectedDay, today);

	// 2. Two-column Bento Cockpit: Left = Next Focus + Project Progress, Right = Week Strip + Agenda
	const bento = parent.createDiv({ cls: 'para-today-bento' });
	const leftCol = bento.createDiv({ cls: 'para-today-bento-left' });
	const rightCol = bento.createDiv({ cls: 'para-today-bento-right' });

	renderNextFocusCard(leftCol, plugin, snap, selectedDay, today);
	renderProjectProgressCard(leftCol, plugin, snap, today);

	// Right column card wrapping week strip + sub-tabs + agenda list
	const scheduleCard = rightCol.createDiv({ cls: 'para-bento-card para-bento-schedule' });
	renderVerticalWeekStrip(scheduleCard, {
		snap,
		today,
		selectedDay,
		onSelectDay,
	});

	// Underline sub-tabs (Agenda / Done / Attention) + right "+ Hızlı yakala"
	const bar = scheduleCard.createDiv({ cls: 'para-subtabs-bar' });
	const subtabs = bar.createDiv({
		cls: 'para-subtabs',
		attr: { role: 'tablist', 'aria-label': 'Gün görünümleri' },
	});

	const tabDefs: Array<{ id: TodaySubTab; label: string; count?: number; warn?: boolean }> = [
		{ id: 'agenda', label: 'Ajanda', count: dayTasks.length + overdue.length },
		{ id: 'done', label: 'Tamamlanan', count: doneTasks.length },
		{ id: 'attention', label: 'Dikkat', count: attentionCount, warn: attentionCount > 0 },
	];

	for (const def of tabDefs) {
		const isActive = subTab === def.id;
		const btn = subtabs.createEl('button', {
			cls: isActive ? 'para-subtab para-subtab-active' : 'para-subtab',
			attr: {
				type: 'button',
				role: 'tab',
				'aria-selected': isActive ? 'true' : 'false',
			},
		});
		btn.createSpan({ text: def.label });
		if (def.count !== undefined && def.count > 0) {
			btn.createSpan({
				cls: def.warn ? 'para-subtab-count para-subtab-count-warn' : 'para-subtab-count',
				text: String(def.count),
			});
		}
		btn.addEventListener('click', () => onSubTab(def.id));
	}

	const barActions = bar.createDiv({ cls: 'para-subtabs-actions' });
	const addTaskBtn = barActions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button' },
	});
	const pIcon = addTaskBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(pIcon, 'plus');
	addTaskBtn.createSpan({ text: 'Hızlı yakala' });
	addTaskBtn.addEventListener('click', () => plugin.openQuickCapture());

	// Sub-tab content
	const content = scheduleCard.createDiv({ cls: 'para-agenda-body' });

	if (subTab === 'attention') {
		renderAttentionPanel(content, plugin, snap, today);
	} else if (subTab === 'done') {
		if (doneTasks.length === 0) {
			content.createDiv({
				cls: 'para-flat-empty',
				text: 'Bu gün için henüz tamamlanan görev yok.',
			});
		} else {
			const list = content.createDiv({ cls: 'para-agenda-list' });
			for (const task of doneTasks) {
				renderAgendaRow(list, plugin, snap, task, { today, isPrimaryFocus: false });
			}
		}
	} else {
		// Compact overdue band at top if any
		if (isToday && overdue.length > 0) {
			renderOverdueStrip(content, plugin, snap, overdue, today);
		}

		// Timed first, then anytime
		const ordered = [...dayTasks].sort((a, b) => {
			if (a.time && !b.time) return -1;
			if (!a.time && b.time) return 1;
			if (a.time && b.time) return a.time.localeCompare(b.time);
			return 0;
		});

		if (ordered.length === 0 && doneTasks.length === 0) {
			renderPlanDayInline(content, plugin, snap, selectedDay, today);
		} else {
			const list = content.createDiv({ cls: 'para-agenda-list' });
			// Show completed tasks muted above (just like frame_03.jpg!)
			for (const done of doneTasks) {
				renderAgendaRow(list, plugin, snap, done, { today, isPrimaryFocus: false });
			}
			ordered.forEach((task, idx) => {
				renderAgendaRow(list, plugin, snap, task, {
					today,
					isPrimaryFocus: idx === 0 || task.status === 'doing',
				});
			});
		}
	}

	// 3. Bottom full-width priority table ("Öncelikli işler")
	renderPriorityTableCard(parent, plugin, snap, today);

	// 4. Optional live Dot-Matrix widget strip preserved below the bento cockpit
	if (plugin.settings.showDotWidgets) {
		renderDotWidgetStrip(parent, plugin, snap, selectedDay, today);
	}

	// Bottom dual-mode capture bar (Not / Görev)
	renderCaptureBar(parent, plugin, {
		placeholder: "Bir düşünce yakala ve Inbox'a gönder…",
		buttonLabel: 'Yakala',
		allowTaskMode: true,
		defaultScheduledDay: selectedDay,
	});
}

function renderAgendaRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	task: TaskItem,
	opts: { today: string; isPrimaryFocus: boolean },
): void {
	const isDone = task.status === 'done';
	const isDoing = task.status === 'doing';
	const proj = projectOf(snap, task);

	const row = parent.createDiv({
		cls: [
			'para-agenda-row',
			isDone ? 'para-agenda-row-done' : '',
			isDoing ? 'para-agenda-row-doing' : '',
		]
			.filter(Boolean)
			.join(' '),
	});
	row.addEventListener('contextmenu', (evt) => {
		showTaskContextMenu(evt, plugin, task);
	});

	// Time column (plain label for done rows, clickable quick-edit for active rows)
	if (isDone) {
		row.createDiv({
			cls: 'para-agenda-time',
			text: task.time ?? 'Bitti',
		});
	} else {
		const timeBtn = row.createEl('button', {
			cls: task.time
				? 'para-agenda-time para-inline-meta-btn'
				: 'para-agenda-time para-inline-meta-btn para-inline-meta-empty',
			text: task.time ?? '—',
			attr: {
				type: 'button',
				title: 'Saat, süre ve öncelik düzenle',
			},
		});
		timeBtn.addEventListener('click', () => {
			new TaskQuickEditModal(plugin.app, plugin, task).open();
		});
	}

	// Status check ring
	const checkBtn = row.createEl('button', {
		cls: isDone
			? 'para-ring-check para-ring-check-done'
			: isDoing
				? 'para-ring-check para-ring-check-doing'
				: 'para-ring-check',
		attr: {
			type: 'button',
			'aria-label': isDone ? 'Görevi yeniden aç' : 'Görevi tamamla',
		},
	});
	if (isDone) {
		setIcon(checkBtn, 'check');
	}
	checkBtn.addEventListener('click', () => {
		const f = getFile(plugin.app, task.path);
		if (!f) return;
		checkBtn.disabled = true;
		void plugin.actions.setTaskStatus(f, isDone ? 'todo' : 'done').catch(() => {
			checkBtn.disabled = false;
		});
	});

	// Main text
	const main = row.createDiv({ cls: 'para-agenda-main' });
	const titleLine = main.createDiv({ cls: 'para-agenda-title-line' });
	if (task.priority && !isDone) {
		const pChip = titleLine.createEl('button', {
			cls:
				task.priority === 1
					? 'para-prio-chip para-prio-1'
					: task.priority === 2
						? 'para-prio-chip para-prio-2'
						: 'para-prio-chip para-prio-3',
			text: `P${task.priority}`,
			attr: { type: 'button', title: 'Önceliği düzenle' },
		});
		pChip.addEventListener('click', () => {
			new TaskQuickEditModal(plugin.app, plugin, task).open();
		});
	}
	const titleBtn = titleLine.createEl('button', {
		cls: isDone ? 'para-agenda-title para-agenda-title-done' : 'para-agenda-title',
		text: task.basename,
		attr: { type: 'button', title: `${task.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, task.path);

	const subParts: string[] = [];
	if (proj) subParts.push(proj.basename);
	else if (task.areaLink) subParts.push(task.areaLink);
	else subParts.push('Bağımsız');
	if (task.repeat) subParts.push(`↻ ${RECURRENCE_LABELS[task.repeat]}`);
	const subProg = subtaskProgress(snap, task.path);
	if (subProg.total > 0) subParts.push(`${subProg.done}/${subProg.total} alt`);
	if (task.parentLink) subParts.push(`↳ ${task.parentLink}`);
	if (task.due) subParts.push(`Son ${task.due}`);
	if (task.spent > 0) subParts.push(`${formatMinutes(task.spent)} odak`);
	if (subParts.length > 0) {
		main.createDiv({ cls: 'para-agenda-sub', text: subParts.join(' · ') });
	}

	// Duration column (avoid empty focusable button on done/unestimated rows)
	if (task.estimate !== undefined && !isDone) {
		const durBtn = row.createEl('button', {
			cls: 'para-agenda-dur para-inline-meta-btn',
			text: formatMinutes(task.estimate),
			attr: {
				type: 'button',
				title: 'Tahmini süreyi düzenle',
			},
		});
		durBtn.addEventListener('click', () => {
			new TaskQuickEditModal(plugin.app, plugin, task).open();
		});
	} else {
		row.createDiv({
			cls: 'para-agenda-dur',
			text: task.estimate !== undefined ? formatMinutes(task.estimate) : '',
		});
	}

	// Right action: Focus / play + subtle context menu trigger
	const actionWrap = row.createDiv({ cls: 'para-agenda-action' });
	if (isDone) {
		const doneIcon = actionWrap.createSpan({ cls: 'para-agenda-done-mark' });
		setIcon(doneIcon, 'check');
	} else if (opts.isPrimaryFocus) {
		const focusBtn = actionWrap.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-crimson',
			attr: { type: 'button' },
		});
		const icon = focusBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(icon, 'play');
		focusBtn.createSpan({ text: 'Odaklan' });
		focusBtn.addEventListener('click', () => plugin.focusTask(task.path));
	} else {
		const playBtn = actionWrap.createEl('button', {
			cls: 'para-agenda-play',
			attr: { type: 'button', 'aria-label': 'Odaklan', title: 'Odaklan' },
		});
		setIcon(playBtn, 'play');
		playBtn.addEventListener('click', () => plugin.focusTask(task.path));
	}

	const moreBtn = actionWrap.createEl('button', {
		cls: 'para-agenda-play para-row-more',
		attr: { type: 'button', 'aria-label': 'Görev menüsü', title: 'Daha fazla işlem' },
	});
	setIcon(moreBtn, 'more-horizontal');
	moreBtn.addEventListener('click', (evt) => {
		showTaskContextMenu(evt, plugin, task);
	});
}

function renderOverdueStrip(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	overdue: TaskItem[],
	today: string,
): void {
	const band = parent.createDiv({ cls: 'para-overdue-band' });
	const head = band.createDiv({ cls: 'para-overdue-head' });
	const left = head.createDiv({ cls: 'para-overdue-title-wrap' });
	const icon = left.createSpan({ cls: 'para-btn-icon' });
	setIcon(icon, 'clock-alert');
	left.createSpan({ cls: 'para-overdue-title', text: `Gecikenler (${overdue.length})` });

	const moveAllBtn = head.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Tümünü bugüne al',
		attr: { type: 'button' },
	});
	moveAllBtn.addEventListener('click', () => {
		moveAllBtn.disabled = true;
		void (async () => {
			for (const t of overdue) {
				const f = getFile(plugin.app, t.path);
				if (f) await plugin.actions.scheduleTask(f, today);
			}
			new Notice(`${overdue.length} görev bugüne alındı.`);
		})();
	});

	const list = band.createDiv({ cls: 'para-overdue-list' });
	const tomorrow = addDays(today, 1);

	for (const task of overdue) {
		const row = list.createDiv({ cls: 'para-overdue-item' });
		const info = row.createDiv({ cls: 'para-task-main' });
		const titleBtn = info.createEl('button', {
			cls: 'para-task-title',
			text: task.basename,
			attr: { type: 'button' },
		});
		bindOpenFileHandlers(titleBtn, plugin.app, task.path);

		const meta = info.createDiv({ cls: 'para-task-meta' });
		const proj = projectOf(snap, task);
		if (proj) meta.createSpan({ cls: 'para-agenda-sub', text: proj.basename });
		if (task.scheduled && task.scheduled < today) {
			meta.createSpan({ cls: 'para-meta-text para-meta-overdue', text: `Plan ${task.scheduled}` });
		}
		if (task.due && task.due < today) {
			meta.createSpan({ cls: 'para-meta-text para-meta-overdue', text: `Son ${task.due}` });
		}

		const actions = row.createDiv({ cls: 'para-task-actions' });
		const todayBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-crimson',
			text: 'Bugüne al',
			attr: { type: 'button' },
		});
		todayBtn.addEventListener('click', () => {
			const f = getFile(plugin.app, task.path);
			if (f) void plugin.actions.scheduleTask(f, today);
		});

		const tmrBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Yarın',
			attr: { type: 'button' },
		});
		tmrBtn.addEventListener('click', () => {
			const f = getFile(plugin.app, task.path);
			if (f) void plugin.actions.scheduleTask(f, tomorrow);
		});

		const dropBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Bırak',
			attr: { type: 'button' },
		});
		dropBtn.addEventListener('click', () => {
			const f = getFile(plugin.app, task.path);
			if (f) void plugin.actions.setTaskStatus(f, 'dropped');
		});
	}
}

function renderPlanDayInline(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	selectedDay: string,
	today: string,
): void {
	const isToday = selectedDay === today;
	const suggestions: Array<{ task: TaskItem; projectName: string }> = [];

	const sortedProjects = activeProjects(snap).sort((a, b) =>
		(a.due ?? '9999-99-99').localeCompare(b.due ?? '9999-99-99'),
	);
	for (const project of sortedProjects) {
		const next = nextTask(snap, project.path);
		if (next && next.scheduled !== selectedDay) {
			suggestions.push({ task: next, projectName: project.basename });
		}
		if (suggestions.length >= 3) break;
	}

	const box = parent.createDiv({ cls: 'para-plan-card' });
	box.createDiv({
		cls: 'para-plan-title',
		text: isToday
			? 'Bugün için henüz görev planlanmadı'
			: `${selectedDay} için planlanmış görev yok`,
	});

	if (suggestions.length === 0) {
		box.createDiv({
			cls: 'para-empty-desc',
			text: 'Aktif projelerde önerilecek görev yok. Projeler ekranından yeni görev ekleyebilir veya aşağıdan hızlıca yakalayabilirsin.',
		});
		const actions = box.createDiv({ cls: 'para-plan-actions' });
		const goBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Projeleri aç',
			attr: { type: 'button' },
		});
		goBtn.addEventListener('click', () => plugin.setActiveTab('projects'));

		const planBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Planlayıcı',
			attr: { type: 'button' },
		});
		planBtn.addEventListener('click', () => plugin.setActiveTab('planner'));
		return;
	}

	box.createDiv({
		cls: 'para-empty-desc',
		text: 'Aktif projelerin sonraki görevlerinden 3 tanesini seçerek güne başla:',
	});

	const list = box.createDiv({ cls: 'para-plan-list' });
	for (const { task, projectName } of suggestions) {
		const item = list.createDiv({ cls: 'para-suggestion-row' });
		item.createDiv({
			cls: 'para-agenda-time',
			text: task.estimate ? formatMinutes(task.estimate) : '—',
		});
		const main = item.createDiv({ cls: 'para-agenda-main' });
		main.createDiv({ cls: 'para-agenda-title', text: task.basename });
		main.createDiv({ cls: 'para-agenda-sub', text: projectName });

		const pickBtn = item.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-crimson',
			text: isToday ? 'Bugüne ekle' : 'Ekle',
			attr: { type: 'button' },
		});
		pickBtn.addEventListener('click', () => {
			const f = getFile(plugin.app, task.path);
			if (f) void plugin.actions.scheduleTask(f, selectedDay);
		});
	}
}

interface AttentionPill {
	label: string;
	detail: string;
	actionLabel: string;
	onClick: () => void;
}

function getAttentionPills(
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	today: string,
): AttentionPill[] {
	const settings = plugin.settings;
	const wip = wipState(snap, { wipLimit: settings.wipLimit });
	const stuck = stuckProjects(snap).length;
	const inbox = inboxCount(snap);
	const misplaced = placementIssues(snap, settings.folders).length;
	const schema = itemsWithSchemaIssues(snap).length;

	const out: AttentionPill[] = [];
	if (inbox > 0) {
		out.push({
			label: `${inbox} kayıt Inbox'ta karar bekliyor`,
			detail: inbox > 10 ? 'Inbox 10 kaydı aştı — triyaj zamanı.' : 'Göreve, projeye, kaynağa veya arşive çevir.',
			actionLabel: 'Inbox aç',
			onClick: () => plugin.setActiveTab('inbox'),
		});
	}
	if (stuck > 0) {
		out.push({
			label: `${stuck} takılı proje`,
			detail: 'Açık sonraki görevi olmayan aktif projeler.',
			actionLabel: 'Projeler',
			onClick: () => plugin.setActiveTab('projects'),
		});
	}
	if (wip.over) {
		out.push({
			label: `WIP sınırı aşıldı (${wip.active}/${wip.limit})`,
			detail: 'Odaklanmak için bir projeyi beklet veya kapat.',
			actionLabel: 'Projeler',
			onClick: () => plugin.setActiveTab('projects'),
		});
	}
	if (misplaced > 0 || schema > 0) {
		out.push({
			label: `Sistem sağlığı: ${misplaced} klasör · ${schema} şema uyarısı`,
			detail: 'Dışarıdan/AI ajanı tarafından değişen kayıtları gözden geçir.',
			actionLabel: 'Sağlık paneli',
			onClick: () => plugin.openOverlay('health'),
		});
	}
	if (new Date().getDay() === settings.reviewDay && plugin.getLastReviewDate() !== today) {
		out.push({
			label: 'Haftalık gözden geçirme günü',
			detail: 'Inbox sıfırla, takılı ve eski projeleri değerlendir.',
			actionLabel: 'Başlat',
			onClick: () => plugin.openOverlay('review'),
		});
	}
	return out;
}

function renderAttentionPanel(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	today: string,
): void {
	const pills = getAttentionPills(plugin, snap, today);
	if (pills.length === 0) {
		parent.createDiv({
			cls: 'para-flat-empty',
			text: 'Her şey yolunda. Acil dikkat gerektiren bir uyarı yok.',
		});
		return;
	}
	const list = parent.createDiv({ cls: 'para-agenda-list' });
	for (const pill of pills) {
		const row = list.createDiv({ cls: 'para-attention-row' });
		const left = row.createDiv({ cls: 'para-attention-left' });
		const dot = left.createSpan({ cls: 'para-attention-dot' });
		dot.setAttr('aria-hidden', 'true');
		const main = left.createDiv({ cls: 'para-agenda-main' });
		main.createDiv({ cls: 'para-agenda-title', text: pill.label });
		main.createDiv({ cls: 'para-agenda-sub', text: pill.detail });
		const btn = row.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-crimson',
			text: pill.actionLabel,
			attr: { type: 'button' },
		});
		btn.addEventListener('click', pill.onClick);
	}
}

function getFile(app: App, path: string): TFile | null {
	const f = app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) return f;
	new Notice('Dosya bulunamadı.');
	return null;
}

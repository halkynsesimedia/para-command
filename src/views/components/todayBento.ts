import { Notice, setIcon, TFile } from 'obsidian';
import { dateBoundsForRange } from '../../data/focusMap';
import {
	activeProjects,
	completedOnDay,
	completedStreak,
	inboxCount,
	isOpenTask,
	isVisibleTask,
	overdueTasks,
	projectOf,
	projectProgress,
	spentInProjects,
	stuckProjects,
	tasksForDay,
	wipState,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { TaskItem } from '../../types';
import { formatDueBadge, formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers } from '../../utils/openFile';
import { createKpiCard } from './kpiStrip';

/**
 * 4-card top KPI strip for `BUGÜN.` inspired by clean executive bento layouts,
 * powered strictly by real PARA vault metrics (no corporate jargon).
 */
export function renderTodayKpiStrip(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	selectedDay: string,
	today: string,
): void {
	const strip = parent.createDiv({
		cls: 'para-kpi-strip',
		attr: { 'aria-label': 'Günlük özet metrikleri' },
	});

	const dayTasks = tasksForDay(snap, selectedDay, today);
	const doneTasks = completedOnDay(snap, selectedDay);
	const totalToday = dayTasks.length + doneTasks.length;
	const donePct = totalToday > 0 ? Math.round((doneTasks.length / totalToday) * 100) : 0;
	const overdue = selectedDay === today ? overdueTasks(snap, today) : [];

	const wip = wipState(snap, { wipLimit: plugin.settings.wipLimit });
	const stuck = stuckProjects(snap).length;
	const wipRatio = wip.limit > 0 ? Math.min(1, wip.active / wip.limit) : 0;

	const plannedMinutes = dayTasks.reduce((sum, t) => sum + (t.estimate ?? 25), 0);
	const capacity = Math.max(30, plugin.settings.dailyCapacityMinutes);
	const capRatio = Math.min(1, plannedMinutes / capacity);
	const overloaded = plannedMinutes > capacity;

	const streak = completedStreak(snap, today);
	const active = activeProjects(snap);
	const weekBounds = dateBoundsForRange('week', today);
	const weekSpent = spentInProjects(
		snap,
		active.map((p) => p.path),
		weekBounds,
	);
	const inbox = inboxCount(snap);

	// 1. Featured dark/inverted KPI card — Günlük tamamlanma
	createKpiCard(strip, {
		featured: true,
		icon: 'zap',
		label: 'Günlük ilerleme',
		badge: overdue.length > 0 ? `${overdue.length} gecikmiş` : donePct >= 80 && totalToday > 0 ? 'Harika' : 'Takipte',
		badgeTone: overdue.length > 0 ? 'warn' : 'neutral',
		value: `${donePct}%`,
		detail: `${doneTasks.length} / ${totalToday} görev`,
		ratio: donePct / 100,
		title: 'Tamamlananlar ve günlük akış',
		onClick: () => plugin.setActiveTab('planner'),
	});

	// 2. Aktif projeler / WIP
	createKpiCard(strip, {
		icon: 'folder-kanban',
		label: 'Aktif projeler',
		badge: stuck > 0 ? `${stuck} takılı` : wip.over ? 'Sınır aşıldı' : 'Dengede',
		badgeTone: stuck > 0 || wip.over ? 'warn' : 'ok',
		value: String(wip.active),
		detail: `/ ${wip.limit} WIP sınırı`,
		ratio: wipRatio,
		title: 'Projeler ekranını aç',
		onClick: () => plugin.setActiveTab('projects'),
	});

	// 3. Günlük yük / Kapasite
	createKpiCard(strip, {
		icon: 'gauge',
		label: 'Günlük yük',
		badge: overloaded ? 'Yoğun' : `${Math.round((plannedMinutes / capacity) * 100)}% dolu`,
		badgeTone: overloaded ? 'warn' : 'neutral',
		value: formatMinutes(plannedMinutes),
		detail: `/ ${formatMinutes(capacity)} kapasite`,
		ratio: capRatio,
		title: 'Planlayıcıyı aç',
		onClick: () => plugin.setActiveTab('planner'),
	});

	// 4. Odak & seri
	createKpiCard(strip, {
		icon: 'flame',
		label: 'Odak & seri',
		badge: inbox > 0 ? `${inbox} inbox` : 'Inbox temiz',
		badgeTone: inbox > 10 ? 'warn' : 'ok',
		value: `${streak} gün`,
		detail: `bu hafta ${formatMinutes(weekSpent)} odak`,
		ratio: Math.min(1, weekSpent / 600), // 10 saatlik haftalık odak referansı
		title: 'Odak haritasını aç',
		onClick: () => plugin.setActiveTab('focus'),
	});
}

/**
 * Prominent "Sıradaki Odak" card modeled after the reference's `Next event` block.
 * Picks the highest-signal task (doing > overdue > timed/P1 > first today task).
 */
export function renderNextFocusCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	selectedDay: string,
	today: string,
): void {
	const dayTasks = tasksForDay(snap, selectedDay, today);
	const overdue = selectedDay === today ? overdueTasks(snap, today) : [];

	const candidate =
		dayTasks.find((t) => t.status === 'doing') ??
		overdue[0] ??
		[...dayTasks].sort((a, b) => {
			if (a.time && !b.time) return -1;
			if (!a.time && b.time) return 1;
			if (a.time && b.time) return a.time.localeCompare(b.time);
			return (a.priority ?? 2) - (b.priority ?? 2);
		})[0];

	const card = parent.createDiv({ cls: 'para-next-focus-card' });

	if (!candidate) {
		const left = card.createDiv({ cls: 'para-next-focus-main' });
		const eyebrow = left.createDiv({ cls: 'para-next-focus-pill' });
		eyebrow.createSpan({ cls: 'para-status-dot para-status-dot-ok' });
		eyebrow.createSpan({ text: 'Sıradaki odak' });
		left.createDiv({ cls: 'para-next-focus-title', text: 'Açık görev yok' });
		left.createDiv({
			cls: 'para-next-focus-sub',
			text: 'Planlayıcıdan görev çekebilir veya aşağıdan hızlıca yeni bir iş ekleyebilirsin.',
		});
		const actions = card.createDiv({ cls: 'para-next-focus-actions' });
		const planBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Planlayıcıyı aç',
			attr: { type: 'button' },
		});
		planBtn.addEventListener('click', () => plugin.setActiveTab('planner'));
		return;
	}

	const isOverdue =
		(Boolean(candidate.scheduled) && (candidate.scheduled ?? '') < today) ||
		(Boolean(candidate.due) && (candidate.due ?? '') < today);
	const proj = projectOf(snap, candidate);

	const left = card.createDiv({ cls: 'para-next-focus-main' });
	const eyebrow = left.createDiv({ cls: 'para-next-focus-pill' });
	eyebrow.createSpan({
		cls:
			candidate.status === 'doing'
				? 'para-status-dot para-status-dot-accent'
				: isOverdue
					? 'para-status-dot para-status-dot-warn'
					: 'para-status-dot para-status-dot-ok',
	});
	eyebrow.createSpan({
		text:
			candidate.status === 'doing'
				? 'Şu an sürüyor'
				: isOverdue
					? 'Gecikmiş öncelik'
					: 'Sıradaki odak',
	});

	const titleBtn = left.createEl('button', {
		cls: 'para-next-focus-title',
		text: candidate.basename,
		attr: { type: 'button', title: `${candidate.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, candidate.path);

	const meta = left.createDiv({ cls: 'para-next-focus-meta' });
	const parts: string[] = [];
	if (proj) parts.push(proj.basename);
	else if (candidate.areaLink) parts.push(candidate.areaLink);
	else parts.push('Bağımsız');
	if (candidate.time) parts.push(candidate.time);
	if (candidate.estimate) parts.push(formatMinutes(candidate.estimate));
	if (candidate.due) parts.push(`Son ${candidate.due}`);
	if (candidate.spent > 0) parts.push(`${formatMinutes(candidate.spent)} odaklandı`);
	meta.setText(parts.length > 0 ? parts.join(' · ') : 'Bugün için planlı');

	const actions = card.createDiv({ cls: 'para-next-focus-actions' });
	const doneBtn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button', title: 'Görevi tamamla', 'aria-label': 'Görevi tamamla' },
	});
	const cIcon = doneBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(cIcon, 'check');
	doneBtn.createSpan({ text: 'Tamamla' });
	doneBtn.addEventListener('click', () => {
		const f = plugin.app.vault.getAbstractFileByPath(candidate.path);
		if (!(f instanceof TFile)) {
			new Notice('Dosya bulunamadı.');
			return;
		}
		doneBtn.disabled = true;
		void plugin.actions.setTaskStatus(f, 'done');
	});

	const focusBtn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-crimson',
		attr: { type: 'button' },
	});
	const pIcon = focusBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(pIcon, 'play');
	focusBtn.createSpan({ text: 'Odaklan' });
	focusBtn.addEventListener('click', () => plugin.focusTask(candidate.path));
}

/**
 * Active projects horizontal progress breakdown + overall SVG donut ring.
 */
export function renderProjectProgressCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	today: string,
): void {
	const active = activeProjects(snap).sort(
		(a, b) =>
			(a.due ?? '9999-99-99').localeCompare(b.due ?? '9999-99-99') ||
			a.basename.localeCompare(b.basename),
	);

	const card = parent.createDiv({ cls: 'para-bento-card para-bento-projects' });
	const head = card.createDiv({ cls: 'para-bento-head' });
	const titleWrap = head.createDiv();
	const titleRow = titleWrap.createDiv({ cls: 'para-bento-title-row' });
	const hIcon = titleRow.createSpan({ cls: 'para-bento-icon' });
	setIcon(hIcon, 'bar-chart-3');
	titleRow.createSpan({ cls: 'para-bento-title', text: 'Proje ilerlemesi' });
	titleWrap.createDiv({
		cls: 'para-bento-sub',
		text:
			active.length > 0
				? `${active.length} aktif proje üzerinden canlı durum`
				: 'Aktif proje bulunmuyor',
	});

	const allBtn = head.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Tümü',
		attr: { type: 'button' },
	});
	allBtn.addEventListener('click', () => plugin.setActiveTab('projects'));

	if (active.length === 0) {
		card.createDiv({
			cls: 'para-flat-empty',
			text: 'Projeler sekmesinden ilk aktif projeni oluşturduğunda ilerleme çubukları burada görünür.',
		});
		return;
	}

	let totalDone = 0;
	let totalTasks = 0;
	for (const p of active) {
		const prog = projectProgress(snap, p.path);
		totalDone += prog.done;
		totalTasks += prog.total;
	}
	const totalOpen = Math.max(0, totalTasks - totalDone);
	const overallPct = totalTasks > 0 ? Math.round((totalDone / totalTasks) * 100) : 0;
	const nearestDue = active.find((p) => p.due)?.due;

	const split = card.createDiv({ cls: 'para-bento-proj-split' });

	// Left: top 4 project bars
	const bars = split.createDiv({ cls: 'para-bento-proj-bars' });
	const top = active.slice(0, 4);
	top.forEach((p, idx) => {
		const prog = projectProgress(snap, p.path);
		const pct = Math.round(prog.ratio * 100);
		const row = bars.createDiv({ cls: 'para-bento-proj-row' });

		const info = row.createDiv({ cls: 'para-bento-proj-info' });
		const nameBtn = info.createEl('button', {
			cls: 'para-bento-proj-name',
			text: p.basename,
			attr: { type: 'button', title: 'Proje detayını aç' },
		});
		nameBtn.addEventListener('click', () => plugin.openProjectDetail(p.path));
		info.createDiv({
			cls: 'para-bento-proj-meta',
			text: `${prog.done}/${prog.total} görev`,
		});

		const track = row.createDiv({ cls: 'para-bento-proj-track' });
		const fill = track.createDiv({
			cls: idx === 0 ? 'para-bento-proj-fill para-bento-proj-fill-primary' : 'para-bento-proj-fill',
		});
		fill.style.width = `${pct}%`;

		row.createSpan({ cls: 'para-bento-proj-pct', text: `${pct}%` });
	});

	// Right: SVG summary ring
	const ringPanel = split.createDiv({ cls: 'para-bento-ring-panel' });
	const ringWrap = ringPanel.createDiv({ cls: 'para-bento-ring-wrap' });
	const radius = 38;
	const circumference = 2 * Math.PI * radius;
	const dashOffset = circumference * (1 - overallPct / 100);

	const svg = ringWrap.createSvg('svg', {
		cls: 'para-bento-ring-svg',
		attr: { viewBox: '0 0 96 96' },
	});

	svg.createSvg('circle', {
		cls: 'para-bento-ring-bg',
		attr: { cx: '48', cy: '48', r: String(radius) },
	});

	svg.createSvg('circle', {
		cls: 'para-bento-ring-fg',
		attr: {
			cx: '48',
			cy: '48',
			r: String(radius),
			'stroke-dasharray': String(circumference),
			'stroke-dashoffset': String(dashOffset),
		},
	});

	const ringCenter = ringWrap.createDiv({ cls: 'para-bento-ring-center' });
	ringCenter.createSpan({ cls: 'para-bento-ring-pct', text: `${overallPct}%` });
	ringCenter.createSpan({ cls: 'para-bento-ring-lbl', text: 'bitti' });

	const stats = ringPanel.createDiv({ cls: 'para-bento-ring-stats' });
	stats.createDiv({ cls: 'para-bento-ring-big', text: String(totalOpen) });
	stats.createDiv({ cls: 'para-bento-ring-sub', text: 'açık görev' });
	if (nearestDue) {
		const dueBadge = formatDueBadge(nearestDue, today);
		stats.createDiv({
			cls: dueBadge.urgent ? 'para-bento-ring-due para-bento-ring-due-urgent' : 'para-bento-ring-due',
			text: `Hedef: ${dueBadge.text}`,
		});
	}
}

/**
 * Bottom full-width "Öncelikli işler" table inspired by `Active deliverables`.
 */
export function renderPriorityTableCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	today: string,
): void {
	const candidates = snap.tasks
		.filter((t) => isVisibleTask(snap, t) && isOpenTask(t))
		.filter((t) => {
			const overdue =
				(Boolean(t.scheduled) && (t.scheduled ?? '') < today) ||
				(Boolean(t.due) && (t.due ?? '') < today);
			return overdue || t.status === 'doing' || t.priority === 1 || t.scheduled === today;
		})
		.sort((a, b) => {
			const aOver =
				(Boolean(a.scheduled) && (a.scheduled ?? '') < today) ||
				(Boolean(a.due) && (a.due ?? '') < today);
			const bOver =
				(Boolean(b.scheduled) && (b.scheduled ?? '') < today) ||
				(Boolean(b.due) && (b.due ?? '') < today);
			if (aOver !== bOver) return aOver ? -1 : 1;
			if (a.status !== b.status) return a.status === 'doing' ? -1 : 1;
			return (a.priority ?? 2) - (b.priority ?? 2);
		});

	const rows = candidates.slice(0, 5);
	const card = parent.createDiv({ cls: 'para-bento-card para-bento-table-card' });

	const head = card.createDiv({ cls: 'para-bento-head' });
	const titleWrap = head.createDiv({ cls: 'para-bento-title-row' });
	titleWrap.createSpan({ cls: 'para-bento-title', text: 'Öncelikli işler' });
	titleWrap.createSpan({ cls: 'para-kpi-badge', text: `${candidates.length} öncelik` });

	const overdueCount = candidates.filter(
		(t) =>
			(Boolean(t.scheduled) && (t.scheduled ?? '') < today) ||
			(Boolean(t.due) && (t.due ?? '') < today),
	).length;
	head.createSpan({
		cls: overdueCount > 0 ? 'para-kpi-badge para-kpi-badge-warn' : 'para-meta-text',
		text: overdueCount > 0 ? `${overdueCount} gecikmiş` : 'Tümü yolunda',
	});

	if (rows.length === 0) {
		card.createDiv({
			cls: 'para-flat-empty',
			text: 'Şu an acil veya gecikmiş öncelikli iş yok.',
		});
		return;
	}

	const table = card.createDiv({ cls: 'para-prio-table' });
	const thead = table.createDiv({ cls: 'para-prio-row para-prio-thead' });
	thead.createDiv({ text: 'GÖREV' });
	thead.createDiv({ text: 'PROJE' });
	thead.createDiv({ text: 'DURUM' });
	thead.createDiv({ text: 'ODAK / SÜRE' });

	for (const task of rows) {
		renderPriorityRow(table, plugin, snap, task, today);
	}
}

function renderPriorityRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	task: TaskItem,
	today: string,
): void {
	const proj = projectOf(snap, task);
	const isOverdue =
		(Boolean(task.scheduled) && (task.scheduled ?? '') < today) ||
		(Boolean(task.due) && (task.due ?? '') < today);

	const row = parent.createDiv({ cls: 'para-prio-row' });

	// Col 1: Task title + sub date
	const colTask = row.createDiv({ cls: 'para-prio-col-task' });
	const titleBtn = colTask.createEl('button', {
		cls: 'para-agenda-title',
		text: task.basename,
		attr: { type: 'button', title: task.path },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, task.path);
	const subParts: string[] = [];
	if (task.due) subParts.push(`Son ${task.due}`);
	else if (task.scheduled) subParts.push(`Plan ${task.scheduled}`);
	if (task.priority === 1) subParts.push('P1');
	if (subParts.length > 0) {
		colTask.createDiv({ cls: 'para-agenda-sub', text: subParts.join(' · ') });
	}

	// Col 2: Project / Area / Standalone
	row.createDiv({
		cls: 'para-prio-col-proj',
		text: proj ? proj.basename : task.areaLink ?? 'Bağımsız',
	});

	// Col 3: Status pill
	const colStatus = row.createDiv({ cls: 'para-prio-col-status' });
	const statusText = isOverdue
		? 'Gecikmiş'
		: task.status === 'doing'
			? 'Sürüyor'
			: task.priority === 1
				? 'Kritik'
				: 'Bugün';
	const pillCls = isOverdue
		? 'para-status-pill para-status-pill-warn'
		: task.status === 'doing'
			? 'para-status-pill para-status-pill-accent'
			: 'para-status-pill';
	const pill = colStatus.createSpan({ cls: pillCls });
	pill.createSpan({ cls: 'para-status-dot' });
	pill.createSpan({ text: statusText });

	// Col 4: Progress / effort bar + quick play
	const colProg = row.createDiv({ cls: 'para-prio-col-prog' });
	const est = task.estimate ?? 25;
	const pct = Math.min(100, Math.round((task.spent / Math.max(1, est)) * 100));
	const track = colProg.createDiv({ cls: 'para-bento-proj-track' });
	const fill = track.createDiv({
		cls: 'para-bento-proj-fill para-bento-proj-fill-primary',
	});
	fill.style.width = `${pct}%`;

	colProg.createSpan({
		cls: 'para-bento-proj-pct',
		text: task.spent > 0 ? `${formatMinutes(task.spent)}` : formatMinutes(est),
	});

	const playBtn = colProg.createEl('button', {
		cls: 'para-agenda-play',
		attr: { type: 'button', 'aria-label': 'Odaklan', title: 'Odaklan' },
	});
	setIcon(playBtn, 'play');
	playBtn.addEventListener('click', () => plugin.focusTask(task.path));
}

import { setIcon, TFile } from 'obsidian';
import {
	completedOnDay,
	isOpenTask,
	isVisibleTask,
	projectOf,
	subtaskProgress,
	tasksForDay,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { TaskItem } from '../../types';
import { showTaskContextMenu } from '../../ui/taskMenu';
import { TaskQuickEditModal } from '../../ui/TaskQuickEditModal';
import { addDays, todayISO } from '../../utils/dates';
import { formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers } from '../../utils/openFile';
import {
	bucketForTime,
	TIME_BUCKETS,
	type TimeBucketDef,
} from '../../utils/plannerBuckets';
import { RECURRENCE_LABELS } from '../../utils/recurrence';
import { renderHero } from './hero';
import { renderKpiStrip } from './kpiStrip';
import { renderSearchBox } from './ParaListView';
import { renderVerticalWeekStrip } from './weekStrip';

const DRAG_MIME = 'text/x-para-task-path';

/**
 * `PLANLAYICI.` screen (U5):
 * - Left column: unplanned open tasks queue (draggable, filterable, drop-target to unschedule)
 * - Top week strip: drop any task onto a day pill to schedule it for that day
 * - Right column: time-of-day buckets (`Sabah`, `Öğle`, `Öğleden sonra`, `Akşam`, `Gün içinde`)
 *   with daily capacity overload warning and right-click context menus.
 */
export function renderPlannerView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	selectedDay: string,
	filterQuery: string,
	onSelectDay: (iso: string) => void,
	onFilterChange: (q: string) => void,
): void {
	const today = todayISO();
	const dayTasks = tasksForDay(snap, selectedDay, today);
	const doneTasks = completedOnDay(snap, selectedDay);
	const totalMinutes = dayTasks.reduce((s, t) => s + (t.estimate ?? 25), 0);
	const capacity = plugin.settings.dailyCapacityMinutes;
	const overloaded = totalMinutes > capacity;

	const allUnplanned = snap.tasks
		.filter((t) => isVisibleTask(snap, t) && isOpenTask(t) && !t.scheduled)
		.sort(
			(a, b) =>
				(a.priority ?? 2) - (b.priority ?? 2) ||
				a.basename.localeCompare(b.basename),
		);

	renderHero(parent, {
		eyebrow: selectedDay,
		heading: 'PLANLAYICI',
		subtitle: selectedDay === today
			? 'Görevleri gün kapsüllerine veya saat dilimlerine sürükle.'
			: `${selectedDay} günü için zaman planlaması.`,
		rightSlot: (side) => {
			const btn = side.createEl('button', {
				cls: 'para-btn para-btn-crimson',
				attr: { type: 'button' },
			});
			const icon = btn.createSpan({ cls: 'para-btn-icon' });
			setIcon(icon, 'plus');
			btn.createSpan({ text: 'Hızlı yakala' });
			btn.addEventListener('click', () => plugin.openQuickCapture());
		},
	});

	// Bento 4-card KPI strip for Planner
	const capRatio = capacity > 0 ? Math.min(1, totalMinutes / capacity) : 0;
	const dayTotal = dayTasks.length + doneTasks.length;
	const doneRatio = dayTotal > 0 ? doneTasks.length / dayTotal : 0;
	const timedCount = dayTasks.filter((t) => Boolean(t.time)).length;
	renderKpiStrip(parent, 'Planlayıcı özet metrikleri', [
		{
			featured: true,
			icon: 'gauge',
			label: 'Kapasite yükü',
			badge: overloaded ? 'Aşıldı' : `${Math.round((totalMinutes / Math.max(1, capacity)) * 100)}% dolu`,
			badgeTone: overloaded ? 'warn' : 'ok',
			value: formatMinutes(totalMinutes),
			detail: `/ ${formatMinutes(capacity)} kapasite`,
			ratio: capRatio,
		},
		{
			icon: 'calendar-check',
			label: 'Planlı görev',
			badge: timedCount > 0 ? `${timedCount} saatli` : 'Esnek',
			badgeTone: 'neutral',
			value: String(dayTasks.length),
			detail: selectedDay === today ? 'bugün için' : selectedDay,
			ratio: capRatio,
		},
		{
			icon: 'inbox',
			label: 'Plansız kuyruk',
			badge: allUnplanned.length > 8 ? 'Kabarıyor' : 'Kontrollü',
			badgeTone: allUnplanned.length > 8 ? 'warn' : 'neutral',
			value: String(allUnplanned.length),
			detail: 'sürükleyip yerleştir',
			ratio: Math.min(1, allUnplanned.length / 20),
		},
		{
			icon: 'check-circle-2',
			label: 'Tamamlanan',
			badge: doneTasks.length > 0 ? 'İlerliyor' : 'Başla',
			badgeTone: doneTasks.length > 0 ? 'ok' : 'neutral',
			value: String(doneTasks.length),
			detail: dayTotal > 0 ? `/ ${dayTotal} görev` : 'henüz yok',
			ratio: doneRatio,
		},
	]);

	// Week strip breathes directly with its own capsules (no outer heavy box)
	const weekWrap = parent.createDiv({ cls: 'para-planner-week-wrap' });
	renderVerticalWeekStrip(weekWrap, {
		snap,
		today,
		selectedDay,
		onSelectDay,
		onMountDay: (btn, iso) => {
			bindDropTarget(btn, (taskPath) => {
				const f = plugin.app.vault.getAbstractFileByPath(taskPath);
				if (!(f instanceof TFile)) return;
				void plugin.actions.scheduleTask(f, iso);
			});
		},
	});

	const grid = parent.createDiv({ cls: 'para-planner-grid' });

	// Left: Unplanned queue (also a drop target to unschedule a planned task)
	const left = grid.createDiv({ cls: 'para-planner-col para-bento-card para-planner-dropzone' });
	bindDropTarget(left, (taskPath) => {
		const f = plugin.app.vault.getAbstractFileByPath(taskPath);
		if (!(f instanceof TFile)) return;
		void plugin.actions.updateTaskMeta(f, { scheduled: null, time: null });
	});

	const leftHead = left.createDiv({ cls: 'para-planner-head' });
	const leftCountTitle = leftHead.createSpan({
		cls: 'para-planner-title',
		text: 'Plansız kuyruk',
	});
	leftHead.createSpan({
		cls: 'para-meta-text',
		text: 'Sürükle → gün / dilim',
	});

	let unplannedContainer!: HTMLDivElement;

	const renderUnplannedList = (rawQuery: string): void => {
		unplannedContainer.empty();
		const q = rawQuery.trim().toLowerCase();
		const filtered = allUnplanned.filter((t) => {
			if (!q) return true;
			const proj = projectOf(snap, t)?.basename ?? '';
			return (
				t.basename.toLowerCase().includes(q) ||
				proj.toLowerCase().includes(q)
			);
		});
		leftCountTitle.setText(
			q
				? `Plansız · ${filtered.length} / ${allUnplanned.length}`
				: 'Plansız kuyruk',
		);

		if (filtered.length === 0) {
			const empty = unplannedContainer.createDiv({ cls: 'para-planner-empty' });
			empty.createDiv({
				cls: 'para-planner-empty-title',
				text: q ? 'Filtreye uyan görev yok' : 'Tüm açık görevler planlı',
			});
			empty.createDiv({
				cls: 'para-planner-empty-sub',
				text: q
					? 'Arama terimini temizleyip tekrar dene.'
					: 'Bir görevi plansıza almak için buraya sürükleyebilir veya yeni görev ekleyebilirsin.',
			});
			if (!q) {
				const quickAdd = empty.createEl('button', {
					cls: 'para-btn para-btn-sm para-btn-ghost',
					attr: { type: 'button' },
				});
				const icon = quickAdd.createSpan({ cls: 'para-btn-icon' });
				setIcon(icon, 'plus');
				quickAdd.createSpan({ text: 'Görev yakala' });
				quickAdd.addEventListener('click', () => plugin.openQuickCapture());
			}
			return;
		}
		const list = unplannedContainer.createDiv({ cls: 'para-unplanned-list' });
		for (const task of filtered) {
			renderUnplannedCard(list, plugin, snap, task, selectedDay);
		}
	};

	renderSearchBox(left, {
		value: filterQuery,
		placeholder: 'Görev veya proje filtrele…',
		ariaLabel: 'Plansız görevleri filtrele',
		onInput: (next) => {
			onFilterChange(next);
			renderUnplannedList(next);
		},
	});
	unplannedContainer = left.createDiv();
	renderUnplannedList(filterQuery);

	// Right: Time-of-day buckets as clean hairline rows (no nested box soup)
	const right = grid.createDiv({ cls: 'para-planner-col para-bento-card' });
	const rightHead = right.createDiv({ cls: 'para-planner-head' });
	rightHead.createSpan({
		cls: 'para-planner-title',
		text: selectedDay === today ? 'Bugünün akışı' : `${selectedDay} akışı`,
	});
	const capWrap = rightHead.createDiv({ cls: 'para-inbox-meta' });
	if (overloaded) {
		capWrap.createSpan({
			cls: 'para-chip para-chip-warn',
			text: `Yoğun · ${formatMinutes(totalMinutes)} / ${formatMinutes(capacity)}`,
		});
	} else {
		capWrap.createSpan({
			cls: 'para-meta-text',
			text: `${TIME_BUCKETS.length} zaman dilimi`,
		});
	}

	if (overloaded) {
		const warn = right.createDiv({ cls: 'para-banner para-banner-warn' });
		const icon = warn.createSpan({ cls: 'para-btn-icon' });
		setIcon(icon, 'alert-triangle');
		warn.createSpan({
			text: `Günlük kapasite (${formatMinutes(capacity)}) aşıldı. Bazı görevleri yarına veya gelecek haftaya sürükleyebilirsin.`,
		});
	}

	const bucketsWrap = right.createDiv({ cls: 'para-buckets-list para-buckets-flat' });
	for (const bucket of TIME_BUCKETS) {
		const bucketTasks = dayTasks
			.filter((t) => bucketForTime(t.time) === bucket.id)
			.sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));
		renderTimeBucket(bucketsWrap, plugin, snap, bucket, bucketTasks, selectedDay);
	}

	if (doneTasks.length > 0) {
		const doneGroup = right.createDiv({ cls: 'para-group' });
		const head = doneGroup.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Tamamlananlar' });
		head.createSpan({ cls: 'para-badge', text: String(doneTasks.length) });
		const list = doneGroup.createDiv({ cls: 'para-timeline-list' });
		for (const done of doneTasks) {
			renderTimeBlock(list, plugin, snap, done, 'done');
		}
	}

	const quickNext = right.createDiv({ cls: 'para-planner-quicknav' });
	const yBtn = quickNext.createEl('button', {
		cls:
			selectedDay === today
				? 'para-btn para-btn-sm para-btn-selected'
				: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Bugün',
		attr: { type: 'button' },
	});
	yBtn.addEventListener('click', () => onSelectDay(today));
	const tmr = addDays(today, 1);
	const tBtn = quickNext.createEl('button', {
		cls:
			selectedDay === tmr
				? 'para-btn para-btn-sm para-btn-selected'
				: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Yarın',
		attr: { type: 'button' },
	});
	tBtn.addEventListener('click', () => onSelectDay(tmr));
}

function renderTimeBucket(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	bucket: TimeBucketDef,
	tasks: TaskItem[],
	selectedDay: string,
): void {
	const isEmpty = tasks.length === 0;
	const box = parent.createDiv({
		cls: isEmpty ? 'para-bucket-row para-bucket-row-empty' : 'para-bucket-row',
	});
	bindDropTarget(box, (taskPath) => {
		const f = plugin.app.vault.getAbstractFileByPath(taskPath);
		if (!(f instanceof TFile)) return;
		void plugin.actions.updateTaskMeta(f, {
			scheduled: selectedDay,
			time: bucket.defaultTime ?? null,
		});
	});

	const head = box.createDiv({ cls: 'para-bucket-row-head' });
	const labelWrap = head.createDiv({ cls: 'para-bucket-row-label' });
	labelWrap.createSpan({ cls: 'para-label', text: bucket.label });
	labelWrap.createSpan({ cls: 'para-meta-text', text: bucket.hint });

	if (isEmpty) {
		head.createSpan({ cls: 'para-bucket-drop-hint', text: 'Görev bırak' });
		return;
	}

	const list = box.createDiv({ cls: 'para-timeline-list' });
	for (const task of tasks) {
		renderTimeBlock(
			list,
			plugin,
			snap,
			task,
			task.status === 'doing' ? 'doing' : 'open',
		);
	}
}

function renderUnplannedCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	task: TaskItem,
	selectedDay: string,
): void {
	const card = parent.createDiv({
		cls: 'para-unplanned-card para-draggable',
		attr: { draggable: 'true' },
	});
	bindDragSource(card, task.path);
	card.addEventListener('contextmenu', (evt) => {
		showTaskContextMenu(evt, plugin, task);
	});

	const info = card.createDiv({ cls: 'para-unplanned-main' });
	const titleLine = info.createDiv({ cls: 'para-agenda-title-line' });
	if (task.priority) {
		titleLine.createSpan({
			cls:
				task.priority === 1
					? 'para-prio-chip para-prio-1'
					: task.priority === 2
						? 'para-prio-chip para-prio-2'
						: 'para-prio-chip para-prio-3',
			text: `P${task.priority}`,
		});
	}
	const titleBtn = titleLine.createEl('button', {
		cls: 'para-agenda-title',
		text: task.basename,
		attr: { type: 'button', title: `${task.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, task.path);
	const proj = projectOf(snap, task);
	const contextLabel = proj ? proj.basename : task.areaLink ?? 'Bağımsız';
	const meta = [
		task.estimate ? formatMinutes(task.estimate) : undefined,
		contextLabel,
		task.due ? `Son ${task.due}` : undefined,
	]
		.filter(Boolean)
		.join(' · ');
	if (meta) info.createDiv({ cls: 'para-agenda-sub', text: meta });

	const addBtn = card.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: {
			type: 'button',
			title: `${selectedDay} gününe ekle`,
			'aria-label': 'Güne ekle',
		},
	});
	const icon = addBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(icon, 'calendar-plus');
	addBtn.createSpan({ text: 'Ekle' });
	addBtn.addEventListener('click', () => {
		const f = plugin.app.vault.getAbstractFileByPath(task.path);
		if (!(f instanceof TFile)) return;
		void plugin.actions.scheduleTask(f, selectedDay);
	});
}

function renderTimeBlock(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	task: TaskItem,
	state: 'done' | 'doing' | 'open',
): void {
	const block = parent.createDiv({
		cls:
			state === 'done'
				? `para-timeblock-inline para-timeblock-${state}`
				: `para-timeblock-inline para-timeblock-${state} para-draggable`,
		...(state !== 'done' ? { attr: { draggable: 'true' } } : {}),
	});
	if (state !== 'done') {
		bindDragSource(block, task.path);
	}
	block.addEventListener('contextmenu', (evt) => {
		showTaskContextMenu(evt, plugin, task);
	});

	// Left: compact inline time badge
	const timeBtn = block.createEl('button', {
		cls: 'para-timeblock-inline-time para-inline-meta-btn',
		text: task.time
			? formatRange(task.time, task.estimate ?? 25)
			: state === 'done'
				? 'Bitti'
				: 'Esnek',
		attr: { type: 'button', title: 'Saat ve süreyi düzenle' },
	});
	timeBtn.addEventListener('click', () => {
		new TaskQuickEditModal(plugin.app, plugin, task).open();
	});

	// Ring check
	const checkBtn = block.createEl('button', {
		cls:
			state === 'done'
				? 'para-ring-check para-ring-check-done'
				: state === 'doing'
					? 'para-ring-check para-ring-check-doing'
					: 'para-ring-check',
		attr: {
			type: 'button',
			'aria-label': state === 'done' ? 'Yeniden aç' : 'Tamamla',
		},
	});
	if (state === 'done') setIcon(checkBtn, 'check');
	checkBtn.addEventListener('click', () => {
		const f = plugin.app.vault.getAbstractFileByPath(task.path);
		if (!(f instanceof TFile)) return;
		void plugin.actions.setTaskStatus(f, state === 'done' ? 'todo' : 'done');
	});

	// Center: Title + Project
	const info = block.createDiv({ cls: 'para-agenda-main' });
	const titleLine = info.createDiv({ cls: 'para-agenda-title-line' });
	if (task.priority && state !== 'done') {
		titleLine.createSpan({
			cls:
				task.priority === 1
					? 'para-prio-chip para-prio-1'
					: task.priority === 2
						? 'para-prio-chip para-prio-2'
						: 'para-prio-chip para-prio-3',
			text: `P${task.priority}`,
		});
	}
	const title = titleLine.createEl('button', {
		cls: state === 'done' ? 'para-agenda-title para-agenda-title-done' : 'para-agenda-title',
		text: task.basename,
		attr: { type: 'button', title: `${task.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(title, plugin.app, task.path);
	const proj = projectOf(snap, task);
	const subProg = subtaskProgress(snap, task.path);
	const subParts = [
		proj ? proj.basename : task.areaLink ?? 'Bağımsız',
		task.repeat ? `↻ ${RECURRENCE_LABELS[task.repeat]}` : undefined,
		subProg.total > 0 ? `${subProg.done}/${subProg.total} alt` : undefined,
		task.parentLink ? `↳ ${task.parentLink}` : undefined,
	].filter(Boolean);
	info.createDiv({
		cls: 'para-agenda-sub',
		text: subParts.join(' · '),
	});

	// Right: Duration + quick actions
	const rightSide = block.createDiv({ cls: 'para-timeblock-inline-right' });
	if (task.estimate) {
		rightSide.createSpan({
			cls: 'para-agenda-dur',
			text: formatMinutes(task.estimate),
		});
	}
	if (state !== 'done') {
		const unschedBtn = rightSide.createEl('button', {
			cls: 'para-agenda-play',
			attr: {
				type: 'button',
				'aria-label': 'Planlamayı kaldır',
				title: 'Plansız listesine geri al',
			},
		});
		setIcon(unschedBtn, 'calendar-x');
		unschedBtn.addEventListener('click', () => {
			const f = plugin.app.vault.getAbstractFileByPath(task.path);
			if (!(f instanceof TFile)) return;
			void plugin.actions.updateTaskMeta(f, { scheduled: null, time: null });
		});

		const play = rightSide.createEl('button', {
			cls: 'para-agenda-play',
			attr: { type: 'button', 'aria-label': 'Odaklan', title: 'Odaklan' },
		});
		setIcon(play, 'play');
		play.addEventListener('click', () => plugin.focusTask(task.path));
	}
}

function bindDragSource(el: HTMLElement, taskPath: string): void {
	el.addEventListener('dragstart', (evt) => {
		if (!evt.dataTransfer) return;
		evt.dataTransfer.setData(DRAG_MIME, taskPath);
		evt.dataTransfer.setData('text/plain', taskPath);
		evt.dataTransfer.effectAllowed = 'move';
		el.addClass('para-is-dragging');
	});
	el.addEventListener('dragend', () => {
		el.removeClass('para-is-dragging');
	});
}

function bindDropTarget(
	el: HTMLElement,
	onDropTask: (taskPath: string) => void,
): void {
	let depth = 0;
	el.addEventListener('dragenter', (evt) => {
		if (!evt.dataTransfer?.types.includes(DRAG_MIME)) return;
		evt.preventDefault();
		depth++;
		el.addClass('para-drop-active');
	});
	el.addEventListener('dragover', (evt) => {
		if (!evt.dataTransfer?.types.includes(DRAG_MIME)) return;
		evt.preventDefault();
		evt.dataTransfer.dropEffect = 'move';
	});
	el.addEventListener('dragleave', () => {
		depth = Math.max(0, depth - 1);
		if (depth === 0) el.removeClass('para-drop-active');
	});
	el.addEventListener('drop', (evt) => {
		depth = 0;
		el.removeClass('para-drop-active');
		const taskPath = evt.dataTransfer?.getData(DRAG_MIME);
		if (!taskPath) return;
		evt.preventDefault();
		evt.stopPropagation();
		onDropTask(taskPath);
	});
}

function formatRange(startHHMM: string, durationMin: number): string {
	const [h = 0, m = 0] = startHHMM.split(':').map(Number);
	const total = h * 60 + m + Math.max(5, durationMin);
	const endH = Math.floor(total / 60) % 24;
	const endM = total % 60;
	return `${startHHMM}–${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

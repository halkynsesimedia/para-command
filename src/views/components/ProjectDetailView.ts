import { App, Notice, setIcon, TFile } from 'obsidian';
import { projectFolderOf } from '../../data/paths';
import {
	compareByDistill,
	DISTILL_LABELS,
	findRelatedNotes,
	nextDistillStage,
} from '../../data/resurface';
import {
	attachmentsInFolder,
	compareTasks,
	openTasksOf,
	projectProgress,
	resourcesInArea,
	tasksOf,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { AttachmentItem, ContainerItem } from '../../types';
import { AreaPickerModal } from '../../ui/AreaPickerModal';
import { CloseProjectModal } from '../../ui/CloseProjectModal';
import { addDays, todayISO } from '../../utils/dates';
import { extractExcerpt } from '../../utils/excerpt';
import { formatDueBadge, formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers, openVaultFile } from '../../utils/openFile';
import { renderAttachmentRow } from './attachmentRow';
import { renderEmptyState } from './hero';
import { renderTaskRow } from './taskRow';

/**
 * Renders the detail control panel for a single project: outcome,
 * progress stats, inline task creation, sortable task list, completion
 * prompt (roadmap C5), and close/archive flow.
 */
export function renderProjectDetailView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	projectPath: string,
): void {
	const raw = snap.byPath.get(projectPath);
	if (!raw || raw.kind !== 'container') {
		const back = parent.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			attr: { type: 'button' },
		});
		const icon = back.createSpan({ cls: 'para-btn-icon' });
		setIcon(icon, 'arrow-left');
		back.createSpan({ text: 'Projelere dön' });
		back.addEventListener('click', () => plugin.openProjectDetail(null));
		renderEmptyState(parent, {
			title: 'Proje bulunamadı',
			description: 'Bu proje taşınmış, silinmiş veya arşivlenmiş olabilir.',
		});
		return;
	}

	const project: ContainerItem = raw;
	const today = todayISO();
	const allTasks = tasksOf(snap, project.path);
	const openTasks = openTasksOf(snap, project.path);
	const doneTasks = allTasks
		.filter((t) => t.status === 'done')
		.sort(compareTasks);
	const progress = projectProgress(snap, project.path);
	const totalEstimate = allTasks.reduce((sum, t) => sum + (t.estimate ?? 0), 0);
	const totalSpent = allTasks.reduce((sum, t) => sum + t.spent, 0);
	const totalPomodoros = allTasks.reduce((sum, t) => sum + t.pomodoros, 0);
	const allDone =
		project.para === 'project' &&
		project.status === 'active' &&
		progress.total > 0 &&
		openTasks.length === 0;

	// Back bar
	const topBar = parent.createDiv({ cls: 'para-detail-topbar' });
	const backBtn = topBar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button' },
	});
	const backIcon = backBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(backIcon, 'arrow-left');
	backBtn.createSpan({ text: 'Projeler' });
	backBtn.addEventListener('click', () => plugin.openProjectDetail(null));

	const topActions = topBar.createDiv({ cls: 'para-inbox-actions' });
	const openNoteBtn = topActions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button' },
	});
	const noteIcon = openNoteBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(noteIcon, 'file-text');
	openNoteBtn.createSpan({ text: 'Notu aç' });
	openNoteBtn.addEventListener('click', (evt) => {
		void openVaultFile(plugin.app, project.path, evt, 'tab');
	});

	const splitBtn = topActions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button', title: 'Notu yan bölmede aç' },
	});
	const splitIcon = splitBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(splitIcon, 'columns-2');
	splitBtn.createSpan({ text: 'Yana aç' });
	splitBtn.addEventListener('click', (evt) => {
		void openVaultFile(plugin.app, project.path, evt, 'split');
	});

	if (project.para === 'project') {
		const isWaiting = project.status === 'waiting';
		const statusBtn = topActions.createEl('button', {
			cls: 'para-btn para-btn-sm',
			text: isWaiting ? 'Aktifleştir' : 'Beklet',
			attr: { type: 'button' },
		});
		statusBtn.addEventListener('click', () => {
			const file = getFile(plugin.app, project.path);
			if (!file) return;
			void plugin.actions
				.setProjectStatus(file, isWaiting ? 'active' : 'waiting')
				.then(() => {
					new Notice(
						isWaiting
							? `Aktifleştirildi: ${project.basename}`
							: `Beklemeye alındı: ${project.basename}`,
					);
				});
		});

		const closeBtn = topActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Projeyi kapat',
			attr: { type: 'button' },
		});
		closeBtn.addEventListener('click', () => {
			new CloseProjectModal(plugin.app, plugin, project, openTasks.length, () => {
				plugin.openProjectDetail(null);
			}).open();
		});
	}

	// Title & badges
	const header = parent.createDiv({ cls: 'para-detail-header' });
	const title = header.createEl('h1', {
		cls: 'para-title para-title-detail',
		text: project.basename,
	});
	title.createSpan({ cls: 'para-square-dot', attr: { 'aria-hidden': 'true' } });

	const meta = header.createDiv({ cls: 'para-inbox-meta' });
	if (project.para === 'archive') {
		meta.createSpan({ cls: 'para-chip', text: 'Arşivde' });
	} else {
		const isWaiting = project.status === 'waiting';
		const statusChip = meta.createEl('button', {
			cls: isWaiting ? 'para-chip para-chip-btn' : 'para-chip para-chip-btn para-chip-ok',
			text: isWaiting ? 'Beklemede' : 'Aktif',
			attr: {
				type: 'button',
				title: isWaiting ? 'Aktifleştirmek için tıkla' : 'Beklemeye almak için tıkla',
			},
		});
		statusChip.addEventListener('click', () => {
			const file = getFile(plugin.app, project.path);
			if (!file) return;
			void plugin.actions.setProjectStatus(file, isWaiting ? 'active' : 'waiting');
		});
	}

	// Editable Area chip + jump to AreaDetailView
	const areaChip = meta.createEl('button', {
		cls: project.areaLink ? 'para-chip para-chip-btn' : 'para-chip para-chip-btn para-chip-muted',
		text: project.areaLink ? `Alan: ${project.areaLink}` : '+ Alan bağla',
		attr: { type: 'button', title: 'Sorumluluk alanını değiştir' },
	});
	areaChip.addEventListener('click', () => {
		const file = getFile(plugin.app, project.path);
		if (!file) return;
		new AreaPickerModal(plugin.app, plugin, async (areaName) => {
			await plugin.actions.setContainerArea(file, areaName);
		}).open();
	});

	if (project.areaLink) {
		const jumpBtn = meta.createEl('button', {
			cls: 'para-chip para-chip-btn',
			attr: { type: 'button', title: `${project.areaLink} alan sayfasını aç` },
		});
		jumpBtn.createSpan({ text: '↗' });
		jumpBtn.addEventListener('click', () => {
			plugin.openAreaDetail(
				project.areaPath ?? `implicit:${project.areaLink ?? ''}`,
			);
		});
	}

	// Editable target due date
	const dueWrap = meta.createDiv({ cls: 'para-inline-due-wrap' });
	if (project.due) {
		const due = formatDueBadge(project.due, today);
		dueWrap.createSpan({
			cls: due.urgent ? 'para-chip para-chip-warn' : 'para-chip',
			text: due.text,
		});
	}
	const dueInput = dueWrap.createEl('input', {
		cls: 'para-date-mini',
		attr: {
			type: 'date',
			value: project.due ?? '',
			'aria-label': 'Hedef tarih',
			title: 'Hedef tarihi değiştir',
		},
	});
	dueInput.addEventListener('change', () => {
		const file = getFile(plugin.app, project.path);
		if (!file) return;
		void plugin.actions.patch(file, { due: dueInput.value.trim() || undefined });
	});

	// Outcome box (editable inline)
	renderOutcomeCard(parent, plugin, project);

	// Collapsible project note excerpt (U4)
	const excerptWrap = parent.createDiv({ cls: 'para-excerpt-wrap' });
	void fillProjectExcerpt(plugin.app, project.path, excerptWrap);

	// All tasks done banner (C5)
	if (allDone) {
		const banner = parent.createDiv({ cls: 'para-banner para-banner-ok' });
		banner.createSpan({
			text: 'Tüm görevler tamamlandı. Bu projeyi kapatıp arşive taşımak ister misin?',
		});
		const btn = banner.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Projeyi kapat',
			attr: { type: 'button' },
		});
		btn.addEventListener('click', () => {
			new CloseProjectModal(plugin.app, plugin, project, 0, () => {
				plugin.openProjectDetail(null);
			}).open();
		});
	}

	// Progress & stats
	const statsCard = parent.createDiv({ cls: 'para-card para-detail-stats' });
	const progRow = statsCard.createDiv({ cls: 'para-progress-row' });
	const track = progRow.createDiv({ cls: 'para-progress-track' });
	const fill = track.createDiv({ cls: 'para-progress-fill' });
	fill.setCssStyles({ width: `${Math.round(progress.ratio * 100)}%` });
	progRow.createSpan({
		cls: 'para-meta-text',
		text: `${progress.done}/${progress.total} (%${Math.round(progress.ratio * 100)})`,
	});

	const metrics = statsCard.createDiv({ cls: 'para-detail-metrics' });
	addMetric(metrics, 'Açık görev', String(openTasks.length));
	addMetric(metrics, 'Planlanan', formatMinutes(totalEstimate));
	addMetric(metrics, 'Harcanan', formatMinutes(totalSpent));
	addMetric(metrics, 'Pomodoro', String(totalPomodoros));

	// Inline add task bar
	if (project.para !== 'archive') {
		renderAddTaskBar(parent, plugin, project, today);
	}

	// Open tasks
	const openGroup = parent.createDiv({ cls: 'para-group' });
	const openHead = openGroup.createDiv({ cls: 'para-group-head' });
	openHead.createSpan({ cls: 'para-label', text: 'Açık görevler' });
	openHead.createSpan({ cls: 'para-badge', text: String(openTasks.length) });

	if (openTasks.length === 0) {
		renderEmptyState(openGroup, {
			title: allDone ? 'Açık görev kalmadı' : 'Bu projede görev yok',
			description: allDone
				? 'Projeyi kapatabilir veya yeni bir görev ekleyebilirsin.'
				: 'Yukarıdaki satırdan ilk görevi ekle; takılı uyarısı otomatik kalkar.',
		});
	} else {
		const list = openGroup.createDiv({ cls: 'para-task-list' });
		for (const task of openTasks) {
			renderTaskRow(list, plugin, task, {
				showScheduleActions: true,
				today,
			});
		}
	}

	// Completed tasks
	if (doneTasks.length > 0) {
		const doneGroup = parent.createDiv({ cls: 'para-group' });
		const doneHead = doneGroup.createDiv({ cls: 'para-group-head' });
		doneHead.createSpan({ cls: 'para-label', text: 'Tamamlananlar' });
		doneHead.createSpan({ cls: 'para-badge', text: String(doneTasks.length) });

		const list = doneGroup.createDiv({ cls: 'para-task-list' });
		for (const task of doneTasks) {
			renderTaskRow(list, plugin, task, { today });
		}
	}

	// Related resources shelf from the project's Area (U4) + Distill ordering
	if (project.areaLink) {
		const related = resourcesInArea(snap, {
			path: project.areaPath,
			name: project.areaLink,
		}).sort(compareByDistill);
		if (related.length > 0) {
			const resGroup = parent.createDiv({ cls: 'para-group' });
			const resHead = resGroup.createDiv({ cls: 'para-group-head para-group-head-split' });
			const rLeft = resHead.createDiv({ cls: 'para-group-head-left' });
			rLeft.createSpan({ cls: 'para-label', text: `İlgili kaynaklar (${project.areaLink})` });
			rLeft.createSpan({ cls: 'para-badge', text: String(related.length) });

			const goAreaBtn = resHead.createEl('button', {
				cls: 'para-btn para-btn-sm para-btn-ghost',
				text: 'Alan sayfası',
				attr: { type: 'button' },
			});
			goAreaBtn.addEventListener('click', () => {
				plugin.openAreaDetail(project.areaPath ?? `implicit:${project.areaLink ?? ''}`);
			});

			const list = resGroup.createDiv({ cls: 'para-agenda-list' });
			for (const res of related) {
				const row = list.createDiv({ cls: 'para-para-row' });
				const main = row.createDiv({ cls: 'para-para-main' });
				const titleLine = main.createDiv({ cls: 'para-inbox-meta' });
				const tBtn = titleLine.createEl('button', {
					cls: 'para-agenda-title',
					text: res.basename,
					attr: { type: 'button', title: `${res.path} (Ctrl+Alt+Tık: yan bölme)` },
				});
				bindOpenFileHandlers(tBtn, plugin.app, res.path);

				const stage = res.distill ?? 'raw';
				const stageChip = titleLine.createEl('button', {
					cls:
						stage === 'evergreen'
							? 'para-chip para-chip-btn para-chip-ok'
							: stage === 'summary'
								? 'para-chip para-chip-btn para-chip-warn'
								: 'para-chip para-chip-btn para-chip-muted',
					text: DISTILL_LABELS[stage],
					attr: { type: 'button', title: 'Damıtma aşamasını değiştir' },
				});
				stageChip.addEventListener('click', () => {
					const f = getFile(plugin.app, res.path);
					if (!f) return;
					void plugin.actions.setResourceDistill(f, nextDistillStage(stage));
				});

				if (res.created) main.createDiv({ cls: 'para-agenda-sub', text: res.created });

				const actions = row.createDiv({ cls: 'para-inbox-actions' });
				const splitRes = actions.createEl('button', {
					cls: 'para-btn para-btn-sm para-btn-ghost',
					text: 'Yana aç',
					attr: { type: 'button' },
				});
				splitRes.addEventListener('click', (evt) => {
					void openVaultFile(plugin.app, res.path, evt, 'split');
				});
			}
		}
	}

	// Project attachments (PDFs, images, office docs inside project folder or linked from note)
	const folderPath = projectFolderOf(project);
	const folderFiles = folderPath ? attachmentsInFolder(snap, folderPath) : [];
	const attByPath = new Map<string, AttachmentItem>(folderFiles.map((a) => [a.path, a]));
	const linkedMap = plugin.app.metadataCache.resolvedLinks[project.path] ?? {};
	for (const targetPath of Object.keys(linkedMap)) {
		if (attByPath.has(targetPath)) continue;
		const match = snap.attachments.find((a) => a.path === targetPath);
		if (match) attByPath.set(match.path, match);
	}
	const projectAttachments = [...attByPath.values()].sort((a, b) => b.mtime - a.mtime);

	if (projectAttachments.length > 0) {
		const filesGroup = parent.createDiv({ cls: 'para-group' });
		const fHead = filesGroup.createDiv({ cls: 'para-group-head' });
		fHead.createSpan({ cls: 'para-label', text: 'Proje dosyaları (PDF, görsel, belge)' });
		fHead.createSpan({ cls: 'para-badge', text: String(projectAttachments.length) });
		const fList = filesGroup.createDiv({ cls: 'para-agenda-list' });
		for (const att of projectAttachments) {
			renderAttachmentRow(fList, plugin, att, {
				metaParts: [
					folderPath && att.parent !== folderPath ? att.parent : undefined,
				],
			});
		}
	}

	// Quiet Archive resurfacing for similar past projects/notes
	const { archives: similarArchives } = findRelatedNotes(snap, {
		query: project.basename,
		area: project.areaLink,
		excludePath: project.path,
		limit: 4,
	});
	if (similarArchives.length > 0) {
		const details = parent.createEl('details', { cls: 'para-details-group' });
		const summary = details.createEl('summary', { cls: 'para-details-summary' });
		summary.createSpan({ cls: 'para-label', text: 'Benzer arşivlenmiş kayıtlar' });
		summary.createSpan({ cls: 'para-badge', text: String(similarArchives.length) });
		const list = details.createDiv({ cls: 'para-agenda-list' });
		for (const arch of similarArchives) {
			const row = list.createDiv({ cls: 'para-para-row' });
			const main = row.createDiv({ cls: 'para-para-main' });
			const tBtn = main.createEl('button', {
				cls: 'para-agenda-title para-agenda-title-done',
				text: arch.basename,
				attr: { type: 'button' },
			});
			bindOpenFileHandlers(tBtn, plugin.app, arch.path);
			const sub = [
				arch.archived ? `Arşiv ${arch.archived}` : 'Arşiv',
				arch.areaLink,
			]
				.filter(Boolean)
				.join(' · ');
			main.createDiv({ cls: 'para-agenda-sub', text: sub });
		}
	}
}

async function fillProjectExcerpt(
	app: App,
	path: string,
	target: HTMLElement,
): Promise<void> {
	const file = app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile)) {
		target.remove();
		return;
	}
	try {
		const content = await app.vault.cachedRead(file);
		if (!target.isConnected) return;
		const excerpt = extractExcerpt(content, 240);
		if (!excerpt) {
			target.remove();
			return;
		}
		const details = target.createEl('details', { cls: 'para-excerpt-details' });
		details.createEl('summary', { cls: 'para-label', text: 'Proje notu özeti' });
		details.createDiv({ cls: 'para-inbox-excerpt', text: excerpt });
	} catch {
		if (target.isConnected) target.remove();
	}
}

function renderOutcomeCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	project: ContainerItem,
): void {
	const box = parent.createDiv({ cls: 'para-outcome-card' });
	box.createDiv({ cls: 'para-label', text: 'Bitti tanımı (outcome)' });
	const row = box.createDiv({ cls: 'para-outcome-row' });
	const input = row.createEl('input', {
		cls: 'para-capture-input',
		attr: {
			type: 'text',
			placeholder: 'Bu proje ne zaman tamamlanmış sayılır?',
			'aria-label': 'Bitti tanımı',
		},
	});
	const initialOutcome = project.outcome ?? '';
	input.value = initialOutcome;
	const saveBtn = row.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Kaydet',
		attr: { type: 'button' },
	});
	saveBtn.disabled = true;

	const syncDirty = (): void => {
		const dirty = input.value.trim() !== initialOutcome;
		saveBtn.disabled = !dirty;
		saveBtn.toggleClass('para-btn-primary', dirty);
		saveBtn.toggleClass('para-btn-ghost', !dirty);
	};
	input.addEventListener('input', syncDirty);

	const save = async (): Promise<void> => {
		const file = getFile(plugin.app, project.path);
		if (!file) return;
		const value = input.value.trim();
		if (value === (project.outcome ?? '')) return;
		saveBtn.disabled = true;
		try {
			await plugin.actions.patch(file, { outcome: value || undefined });
			new Notice('Bitti tanımı güncellendi.');
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Kaydedilemedi: ${msg}`);
		} finally {
			saveBtn.disabled = false;
		}
	};

	saveBtn.addEventListener('click', () => {
		void save();
	});
	input.addEventListener('keydown', (evt: KeyboardEvent) => {
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void save();
		}
	});
}

function renderAddTaskBar(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	project: ContainerItem,
	today: string,
): void {
	const bar = parent.createDiv({ cls: 'para-add-task-bar' });
	const titleInput = bar.createEl('input', {
		cls: 'para-capture-input para-add-task-title',
		attr: {
			type: 'text',
			placeholder: 'Bu projeye yeni görev ekle…',
			'aria-label': 'Yeni görev başlığı',
		},
	});

	const whenSelect = bar.createEl('select', {
		cls: 'para-select-mini',
		attr: { 'aria-label': 'Plan günü' },
	});
	whenSelect.createEl('option', { value: '', text: 'Plansız' });
	whenSelect.createEl('option', { value: today, text: 'Bugün' });
	whenSelect.createEl('option', { value: addDays(today, 1), text: 'Yarın' });

	const estInput = bar.createEl('input', {
		cls: 'para-num-mini',
		attr: {
			type: 'number',
			min: '5',
			max: '480',
			step: '5',
			placeholder: 'dk',
			'aria-label': 'Tahmini süre (dakika)',
		},
	});

	const addBtn = bar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-primary',
		attr: { type: 'button' },
	});
	const icon = addBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(icon, 'plus');
	addBtn.createSpan({ text: 'Ekle' });

	const submit = async (): Promise<void> => {
		const title = titleInput.value.trim();
		if (!title) {
			titleInput.focus();
			return;
		}
		const projectFile = getFile(plugin.app, project.path);
		if (!projectFile) return;

		const rawEst = estInput.value.trim();
		const estimate = rawEst && /^\d+$/.test(rawEst) ? Number(rawEst) : undefined;
		addBtn.disabled = true;
		titleInput.disabled = true;
		try {
			await plugin.actions.createTask(title, {
				project: projectFile,
				scheduled: whenSelect.value || undefined,
				estimate,
			});
			titleInput.value = '';
			estInput.value = '';
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Görev eklenemedi: ${msg}`);
		} finally {
			addBtn.disabled = false;
			titleInput.disabled = false;
			titleInput.focus();
		}
	};

	addBtn.addEventListener('click', () => {
		void submit();
	});
	titleInput.addEventListener('keydown', (evt: KeyboardEvent) => {
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void submit();
		}
	});
}

function addMetric(parent: HTMLElement, label: string, value: string): void {
	const box = parent.createDiv({ cls: 'para-metric' });
	box.createDiv({ cls: 'para-metric-val', text: value });
	box.createDiv({ cls: 'para-label', text: label });
}

function getFile(app: App, path: string): TFile | null {
	const f = app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) return f;
	new Notice('Dosya bulunamadı.');
	return null;
}

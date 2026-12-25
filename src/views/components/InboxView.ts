import { App, Notice, setIcon, TFile } from 'obsidian';
import { joinPath, rootFolderFor } from '../../data/paths';
import {
	attachmentsInPara,
	inboxNotes,
	unassignedTasks,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { ContainerItem, TaskItem } from '../../types';
import { AreaPickerModal } from '../../ui/AreaPickerModal';
import { ProjectPickerModal } from '../../ui/ProjectPickerModal';
import { todayISO, toISODate } from '../../utils/dates';
import { extractExcerpt } from '../../utils/excerpt';
import { bindOpenFileHandlers } from '../../utils/openFile';
import { renderAttachmentRow } from './attachmentRow';
import { renderCaptureBar } from './captureBar';
import { renderEmptyState, renderHero } from './hero';
import { renderKpiStrip } from './kpiStrip';

/**
 * Renders the `INBOX.` triage screen: both raw `para: inbox` notes and
 * unassigned open tasks. Every action is a single decision (or 2 clicks
 * when selecting a project).
 */
export function renderInboxView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	selectedIndex = 0,
	onSelect?: (index: number) => void,
): void {
	const notes = inboxNotes(snap);
	const looseTasks = unassignedTasks(snap);
	const inboxFiles = attachmentsInPara(snap, 'inbox');
	const total = notes.length + looseTasks.length + inboxFiles.length;
	const clamped = total > 0 ? Math.max(0, Math.min(total - 1, selectedIndex)) : -1;

	renderHero(parent, {
		heading: 'INBOX',
		subtitle:
			total === 0
				? 'Karar bekleyen kayıt yok · Masa temiz'
				: `${notes.length} not · ${looseTasks.length} projesiz görev${inboxFiles.length > 0 ? ` · ${inboxFiles.length} dosya` : ''} · Toplam ${total} karar`,
	});

	// Bento 4-card KPI strip for Inbox
	renderKpiStrip(parent, 'Inbox özet metrikleri', [
		{
			featured: true,
			icon: 'inbox',
			label: 'Bekleyen karar',
			badge: total === 0 ? 'Sıfırlandı' : total > 10 ? 'Triyaj zamanı' : 'Açık',
			badgeTone: total === 0 ? 'ok' : total > 10 ? 'warn' : 'neutral',
			value: String(total),
			detail: total === 0 ? 'masa temiz' : 'toplam kayıt',
			ratio: Math.min(1, total / 15),
		},
		{
			icon: 'file-text',
			label: 'Gelen notlar',
			badge: notes.length > 0 ? 'İşle' : 'Temiz',
			badgeTone: notes.length > 0 ? 'neutral' : 'ok',
			value: String(notes.length),
			detail: 'sınıflandırılacak',
			ratio: total > 0 ? notes.length / total : 0,
		},
		{
			icon: 'check-square',
			label: 'Projesiz görev',
			badge: looseTasks.length > 0 ? 'Bağla' : 'Temiz',
			badgeTone: looseTasks.length > 0 ? 'warn' : 'ok',
			value: String(looseTasks.length),
			detail: 'projesi eksik',
			ratio: total > 0 ? looseTasks.length / total : 0,
		},
		{
			icon: 'paperclip',
			label: 'Gelen dosyalar',
			badge: inboxFiles.length > 0 ? 'Taşı' : 'Temiz',
			badgeTone: inboxFiles.length > 0 ? 'neutral' : 'ok',
			value: String(inboxFiles.length),
			detail: 'PDF, görsel, belge',
			ratio: total > 0 ? inboxFiles.length / total : 0,
		},
	]);

	renderCaptureBar(parent, plugin, {
		placeholder: "Yeni bir fikir yakala ve Inbox'a düşür…",
		buttonLabel: 'Yakala',
	});

	if (total === 0) {
		renderEmptyState(parent, {
			title: 'Inbox sıfırlandı',
			description:
				'Tüm yakalamalar sınıflandırıldı. Yeni bir düşünce geldiğinde yukarıdaki çubuktan tek satırda kaydedebilirsin.',
		});
		return;
	}

	if (notes.length > 0) {
		const group = parent.createDiv({ cls: 'para-group para-bento-card para-bento-section' });
		const head = group.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Gelen notlar' });
		head.createSpan({ cls: 'para-badge', text: String(notes.length) });

		const list = group.createDiv({ cls: 'para-inbox-list' });
		notes.forEach((note, idx) => {
			renderNoteCard(list, plugin, note, idx === clamped, () => onSelect?.(idx));
		});
	}

	if (looseTasks.length > 0) {
		const group = parent.createDiv({ cls: 'para-group para-bento-card para-bento-section' });
		const head = group.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Projesiz görevler' });
		head.createSpan({ cls: 'para-badge', text: String(looseTasks.length) });

		const list = group.createDiv({ cls: 'para-inbox-list' });
		looseTasks.forEach((task, idx) => {
			const globalIdx = notes.length + idx;
			renderLooseTaskCard(
				list,
				plugin,
				task,
				globalIdx === clamped,
				() => onSelect?.(globalIdx),
			);
		});
	}

	if (inboxFiles.length > 0) {
		const group = parent.createDiv({ cls: 'para-group para-bento-card para-bento-section' });
		const head = group.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Gelen dosyalar (PDF, görsel, belge)' });
		head.createSpan({ cls: 'para-badge', text: String(inboxFiles.length) });

		const list = group.createDiv({ cls: 'para-inbox-list' });
		for (const att of inboxFiles) {
			renderAttachmentRow(list, plugin, att, {
				metaParts: [att.subpath],
				showSplitButton: false,
				showMenuButton: false,
				renderExtraActions: (actions) => {
					const projBtn = actions.createEl('button', {
						cls: 'para-btn para-btn-sm',
						text: 'Projeye taşı',
						attr: { type: 'button' },
					});
					projBtn.addEventListener('click', () => {
						const f = getFile(plugin.app, att.path);
						if (!f) return;
						new ProjectPickerModal(plugin.app, plugin, (proj) => {
							if (!proj) return;
							const pf = plugin.app.vault.getAbstractFileByPath(proj.path);
							if (!(pf instanceof TFile) || !pf.parent) return;
							void plugin.actions
								.moveAttachmentToFolder(f, pf.parent.path, `Projeye taşındı: ${att.name}`)
								.then(() => new Notice(`Projeye taşındı: ${proj.basename}`));
						}).open();
					});

					const resBtn = actions.createEl('button', {
						cls: 'para-btn para-btn-sm para-btn-ghost',
						text: 'Kaynak yap',
						attr: { type: 'button' },
					});
					resBtn.addEventListener('click', () => {
						const f = getFile(plugin.app, att.path);
						if (!f) return;
						void plugin.actions
							.moveAttachmentToFolder(
								f,
								rootFolderFor('resource', plugin.settings.folders),
								`Kaynak yapıldı: ${att.name}`,
							)
							.then(() => new Notice(`Resources'a taşındı: ${att.name}`));
					});

					const areaBtn = actions.createEl('button', {
						cls: 'para-btn para-btn-sm para-btn-ghost',
						text: 'Alana taşı',
						attr: { type: 'button' },
					});
					areaBtn.addEventListener('click', () => {
						const f = getFile(plugin.app, att.path);
						if (!f) return;
						new AreaPickerModal(
							plugin.app,
							plugin,
							(areaName) => {
								if (!areaName) return;
								void plugin.actions
									.moveAttachmentToFolder(
										f,
										joinPath(plugin.settings.folders.areas, areaName),
										`Alana taşındı: ${att.name}`,
									)
									.then(() => new Notice(`Alana taşındı: ${areaName}`));
							},
							false,
						).open();
					});

					const archBtn = actions.createEl('button', {
						cls: 'para-btn para-btn-sm para-btn-ghost para-btn-danger-ghost',
						text: 'Arşivle',
						attr: { type: 'button' },
					});
					archBtn.addEventListener('click', () => {
						const f = getFile(plugin.app, att.path);
						if (!f) return;
						void plugin.actions
							.moveAttachmentToFolder(
								f,
								rootFolderFor('archive', plugin.settings.folders),
								`Arşivlendi: ${att.name}`,
							)
							.then(() => new Notice(`Arşive taşındı: ${att.name}`));
					});
				},
			});
		}
	}

	renderShortcutHint(parent);
}

function renderShortcutHint(parent: HTMLElement): void {
	const bar = parent.createDiv({ cls: 'para-shortcut-hint' });
	const hints: Array<[string, string]> = [
		['j / k', 'Seç'],
		['t', 'Görev'],
		['p', 'Proje'],
		['l', 'Alana bağla'],
		['r', 'Kaynak'],
		['a', 'Arşiv'],
	];
	for (const [key, label] of hints) {
		const item = bar.createSpan({ cls: 'para-hint-item' });
		item.createEl('kbd', { cls: 'para-kbd', text: key });
		item.createSpan({ text: label });
	}
}

function renderNoteCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	note: ContainerItem,
	selected = false,
	onSelect?: () => void,
): void {
	const card = parent.createDiv({
		cls: selected ? 'para-inbox-card para-inbox-card-selected' : 'para-inbox-card',
	});
	card.addEventListener('click', (evt) => {
		if (!(evt.target instanceof HTMLElement)) return;
		if (evt.target.closest('button')) return;
		onSelect?.();
	});
	const head = card.createDiv({ cls: 'para-inbox-head' });

	const titleBtn = head.createEl('button', {
		cls: 'para-inbox-title',
		text: note.basename,
		attr: { type: 'button', title: `${note.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, note.path);

	const meta = head.createDiv({ cls: 'para-inbox-meta' });
	meta.createSpan({ cls: 'para-chip', text: 'Not' });
	meta.createSpan({
		cls: 'para-meta-text',
		text: note.created ?? toISODate(new Date(note.mtime)),
	});
	if (note.issues.length > 0) {
		meta.createSpan({
			cls: 'para-chip para-chip-warn',
			text: `${note.issues.length} şema uyarısı`,
		});
	}

	const excerptEl = card.createDiv({ cls: 'para-inbox-excerpt' });
	void fillExcerpt(plugin.app, note.path, excerptEl);

	const actions = card.createDiv({ cls: 'para-inbox-actions para-card-actions-split' });
	const toTaskBtn = makeActionBtn(actions, 'Göreve çevir', 'check-square', 'primary');
	toTaskBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, note.path);
		if (!file) return;
		new ProjectPickerModal(plugin.app, plugin, async (project) => {
			await runAction(toTaskBtn, async () => {
				await plugin.actions.convertToTask(file, project);
				new Notice(
					project
						? `Göreve çevrildi → ${project.basename}`
						: 'Projesiz göreve çevrildi',
				);
			});
		}).open();
	});

	const toProjectBtn = makeActionBtn(actions, 'Proje yap', 'folder-plus', 'default');
	toProjectBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, note.path);
		if (!file) return;
		void runAction(toProjectBtn, async () => {
			await plugin.actions.convertToProject(file);
			new Notice(`Proje oluşturuldu: ${note.basename}`);
		});
	});

	const toAreaBtn = makeActionBtn(actions, 'Alana bağla', 'layers', 'default');
	toAreaBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, note.path);
		if (!file) return;
		new AreaPickerModal(
			plugin.app,
			plugin,
			async (areaName) => {
				if (!areaName) return;
				await runAction(toAreaBtn, async () => {
					await plugin.actions.fileToAreaAsResource(file, areaName);
					new Notice(`Alana bağlandı → ${areaName}`);
				});
			},
			false,
		).open();
	});

	const toResourceBtn = makeActionBtn(actions, 'Kaynak yap', 'book-open', 'default');
	toResourceBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, note.path);
		if (!file) return;
		void runAction(toResourceBtn, async () => {
			await plugin.actions.setPara(file, 'resource');
			new Notice(`Kaynaklara taşındı: ${note.basename}`);
		});
	});

	const archiveBtn = makeActionBtn(actions, 'Arşivle', 'archive', 'ghost');
	archiveBtn.addClass('para-action-end');
	archiveBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, note.path);
		if (!file) return;
		void runAction(archiveBtn, async () => {
			await plugin.actions.setPara(file, 'archive');
			new Notice(`Arşivlendi: ${note.basename}`);
		});
	});
}

function renderLooseTaskCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	task: TaskItem,
	selected = false,
	onSelect?: () => void,
): void {
	const card = parent.createDiv({
		cls: selected ? 'para-inbox-card para-inbox-card-selected' : 'para-inbox-card',
	});
	card.addEventListener('click', (evt) => {
		if (!(evt.target instanceof HTMLElement)) return;
		if (evt.target.closest('button')) return;
		onSelect?.();
	});
	const head = card.createDiv({ cls: 'para-inbox-head' });

	const titleBtn = head.createEl('button', {
		cls: 'para-inbox-title',
		text: task.basename,
		attr: { type: 'button', title: `${task.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, task.path);

	const meta = head.createDiv({ cls: 'para-inbox-meta' });
	meta.createSpan({ cls: 'para-chip', text: 'Görev' });
	if (task.projectLink) {
		meta.createSpan({
			cls: 'para-chip para-chip-warn',
			text: `Bulunamayan proje: ${task.projectLink}`,
		});
	}
	if (task.scheduled) {
		meta.createSpan({ cls: 'para-meta-text', text: `Plan: ${task.scheduled}` });
	} else if (task.created) {
		meta.createSpan({ cls: 'para-meta-text', text: task.created });
	}
	if (task.issues.length > 0) {
		meta.createSpan({
			cls: 'para-chip para-chip-warn',
			text: `${task.issues.length} şema uyarısı`,
		});
	}

	const excerptEl = card.createDiv({ cls: 'para-inbox-excerpt' });
	void fillExcerpt(plugin.app, task.path, excerptEl);

	const actions = card.createDiv({ cls: 'para-inbox-actions para-card-actions-split' });
	const linkBtn = makeActionBtn(actions, 'Projeye bağla', 'folder-input', 'primary');
	linkBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, task.path);
		if (!file) return;
		new ProjectPickerModal(
			plugin.app,
			plugin,
			async (project) => {
				if (!project) return;
				await runAction(linkBtn, async () => {
					await plugin.actions.assignTaskProject(file, project);
					new Notice(`Projeye bağlandı → ${project.basename}`);
				});
			},
			false,
		).open();
	});

	const todayBtn = makeActionBtn(actions, 'Bugüne planla', 'calendar-plus', 'default');
	todayBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, task.path);
		if (!file) return;
		void runAction(todayBtn, async () => {
			await plugin.actions.scheduleTask(file, todayISO());
			new Notice(`Bugüne planlandı: ${task.basename}`);
		});
	});

	const doneBtn = makeActionBtn(actions, 'Tamamla', 'check', 'default');
	doneBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, task.path);
		if (!file) return;
		void runAction(doneBtn, async () => {
			await plugin.actions.setTaskStatus(file, 'done');
			new Notice(`Tamamlandı: ${task.basename}`);
		});
	});

	const dropBtn = makeActionBtn(actions, 'Bırak', 'x', 'ghost');
	dropBtn.addClass('para-action-end');
	dropBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, task.path);
		if (!file) return;
		void runAction(dropBtn, async () => {
			await plugin.actions.setTaskStatus(file, 'dropped');
			new Notice(`Bırakıldı: ${task.basename}`);
		});
	});
}

function makeActionBtn(
	parent: HTMLElement,
	label: string,
	iconName: string,
	variant: 'primary' | 'default' | 'ghost',
): HTMLButtonElement {
	const variantCls =
		variant === 'primary'
			? 'para-btn-primary'
			: variant === 'ghost'
				? 'para-btn-ghost'
				: '';
	const btn = parent.createEl('button', {
		cls: `para-btn para-btn-sm ${variantCls}`.trim(),
		attr: { type: 'button' },
	});
	const icon = btn.createSpan({ cls: 'para-btn-icon' });
	setIcon(icon, iconName);
	btn.createSpan({ text: label });
	return btn;
}

async function fillExcerpt(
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
		const excerpt = extractExcerpt(content);
		if (excerpt) {
			target.setText(excerpt);
		} else {
			target.remove();
		}
	} catch {
		if (target.isConnected) target.remove();
	}
}

async function runAction(
	btn: HTMLButtonElement,
	fn: () => Promise<void>,
): Promise<void> {
	btn.disabled = true;
	try {
		await fn();
	} catch (error) {
		btn.disabled = false;
		const msg = error instanceof Error ? error.message : String(error);
		new Notice(`İşlem başarısız: ${msg}`);
	}
}

function getFile(app: App, path: string): TFile | null {
	const file = app.vault.getAbstractFileByPath(path);
	if (file instanceof TFile) return file;
	new Notice('Dosya bulunamadı.');
	return null;
}

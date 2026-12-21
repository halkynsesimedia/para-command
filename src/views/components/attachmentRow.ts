import { Menu, Notice, setIcon, TFile } from 'obsidian';
import { joinPath, rootFolderFor } from '../../data/paths';
import type ParaCommandPlugin from '../../main';
import type { AttachmentItem } from '../../types';
import { AreaPickerModal } from '../../ui/AreaPickerModal';
import { ProjectPickerModal } from '../../ui/ProjectPickerModal';
import { formatFileSize, iconForExtension } from '../../utils/format';
import { bindOpenFileHandlers, openVaultFile } from '../../utils/openFile';

export interface AttachmentRowOptions {
	/** Optional extra metadata parts shown after format & size. */
	metaParts?: Array<string | undefined>;
	/** Optional usage count in active projects. */
	usedInProjects?: number;
	/** Optional custom action buttons rendered before the split/menu buttons. */
	renderExtraActions?: (actionsEl: HTMLElement) => void;
	/** Show split-open (`Yana aç`) button (default true). */
	showSplitButton?: boolean;
	/** Show `⋯` context menu button (default true). */
	showMenuButton?: boolean;
}

/**
 * Shared row renderer for non-Markdown files (PDF, images, office docs, media)
 * across Projects, Areas, Resources, Inbox, and Archive.
 */
export function renderAttachmentRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	att: AttachmentItem,
	options: AttachmentRowOptions = {},
): HTMLElement {
	const row = parent.createDiv({ cls: 'para-para-row para-att-row' });

	const main = row.createDiv({ cls: 'para-para-main' });
	const titleRow = main.createDiv({ cls: 'para-att-title-row' });

	const extIcon = titleRow.createSpan({
		cls: 'para-att-icon',
		attr: { 'aria-hidden': 'true' },
	});
	setIcon(extIcon, iconForExtension(att.extension));

	const titleBtn = titleRow.createEl('button', {
		cls: 'para-agenda-title',
		text: att.name,
		attr: {
			type: 'button',
			title: `${att.path} (Ctrl+Alt+Tık: yan bölmede aç)`,
		},
	});
	bindOpenFileHandlers(titleBtn, plugin.app, att.path);

	if (att.extension) {
		titleRow.createSpan({
			cls: 'para-chip para-att-ext',
			text: att.extension.toUpperCase(),
		});
	}

	const meta = [
		formatFileSize(att.size),
		...(options.metaParts ?? []),
		options.usedInProjects && options.usedInProjects > 0
			? `${options.usedInProjects} projede`
			: undefined,
	]
		.filter(Boolean)
		.join(' · ');
	if (meta) {
		main.createDiv({ cls: 'para-agenda-sub', text: meta });
	}

	const actions = row.createDiv({ cls: 'para-inbox-actions' });
	options.renderExtraActions?.(actions);

	if (options.showSplitButton !== false) {
		const splitBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			attr: { type: 'button', title: 'Yan bölmede aç' },
		});
		const sIcon = splitBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(sIcon, 'columns-2');
		splitBtn.createSpan({ text: 'Yana aç' });
		splitBtn.addEventListener('click', (evt) => {
			void openVaultFile(plugin.app, att.path, evt, 'split');
		});
	}

	if (options.showMenuButton !== false) {
		const menuBtn = actions.createEl('button', {
			cls: 'para-icon-btn',
			attr: { type: 'button', 'aria-label': 'Dosya işlemleri' },
		});
		setIcon(menuBtn, 'more-horizontal');
		menuBtn.addEventListener('click', (evt) => {
			openAttachmentMenu(plugin, att, evt);
		});
	}

	row.addEventListener('contextmenu', (evt) => {
		evt.preventDefault();
		openAttachmentMenu(plugin, att, evt);
	});

	return row;
}

function openAttachmentMenu(
	plugin: ParaCommandPlugin,
	att: AttachmentItem,
	evt: MouseEvent,
): void {
	const file = plugin.app.vault.getAbstractFileByPath(att.path);
	if (!(file instanceof TFile)) {
		new Notice('Dosya bulunamadı.');
		return;
	}
	const folders = plugin.settings.folders;
	const menu = new Menu();

	menu.addItem((i) =>
		i
			.setTitle('Dosyayı aç')
			.setIcon(iconForExtension(att.extension))
			.onClick(() => {
				void openVaultFile(plugin.app, att.path, evt, 'tab');
			}),
	);
	menu.addItem((i) =>
		i
			.setTitle('Yan bölmede aç')
			.setIcon('columns-2')
			.onClick(() => {
				void openVaultFile(plugin.app, att.path, evt, 'split');
			}),
	);
	menu.addSeparator();

	menu.addItem((i) =>
		i
			.setTitle('Projeye taşı…')
			.setIcon('folder-kanban')
			.onClick(() => {
				new ProjectPickerModal(plugin.app, plugin, (proj) => {
					if (!proj) return;
					const projFile = plugin.app.vault.getAbstractFileByPath(proj.path);
					if (!(projFile instanceof TFile) || !projFile.parent) return;
					void plugin.actions
						.moveAttachmentToFolder(
							file,
							projFile.parent.path,
							`Dosya projeye taşındı: ${att.name}`,
						)
						.then(() => new Notice(`Projeye taşındı: ${proj.basename}`));
				}).open();
			}),
	);

	menu.addItem((i) =>
		i
			.setTitle('Alana taşı…')
			.setIcon('layers')
			.onClick(() => {
				new AreaPickerModal(
					plugin.app,
					plugin,
					(areaName) => {
						if (!areaName) return;
						const targetDir = joinPath(folders.areas, areaName);
						void plugin.actions
							.moveAttachmentToFolder(
								file,
								targetDir,
								`Dosya alana taşındı: ${att.name}`,
							)
							.then(() => new Notice(`Alana taşındı: ${areaName}`));
					},
					false,
				).open();
			}),
	);

	if (att.para !== 'resource') {
		menu.addItem((i) =>
			i
				.setTitle("Resources'a taşı")
				.setIcon('book-open')
				.onClick(() => {
					void plugin.actions
						.moveAttachmentToFolder(
							file,
							rootFolderFor('resource', folders),
							`Resources'a taşındı: ${att.name}`,
						)
						.then(() => new Notice(`Resources klasörüne taşındı: ${att.name}`));
				}),
		);
	}

	if (att.para !== 'archive') {
		menu.addItem((i) =>
			i
				.setTitle('Arşivle')
				.setIcon('archive')
				.onClick(() => {
					void plugin.actions
						.moveAttachmentToFolder(
							file,
							rootFolderFor('archive', folders),
							`Arşivlendi: ${att.name}`,
						)
						.then(() => new Notice(`Arşive taşındı: ${att.name}`));
				}),
		);
	}

	menu.showAtMouseEvent(evt);
}

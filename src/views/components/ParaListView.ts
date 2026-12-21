import { App, Notice, setIcon, TFile } from 'obsidian';
import { rootFolderFor } from '../../data/paths';
import {
	activeProjects,
	attachmentsInPara,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import { bindOpenFileHandlers } from '../../utils/openFile';
import { renderAttachmentRow } from './attachmentRow';
import { renderEmptyState, renderHero } from './hero';

/**
 * Archive view and shared focus-preserving search filter input.
 */

// ---------------------------------------------------------------------------
// ARCHIVE.

export function renderArchiveView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	query: string,
	onQueryChange: (q: string) => void,
): void {
	const all = snap.containers
		.filter((c) => c.para === 'archive')
		.sort(
			(a, b) =>
				(b.archived ?? '').localeCompare(a.archived ?? '') || b.mtime - a.mtime,
		);
	const archivedFiles = attachmentsInPara(snap, 'archive');
	const totalArchiveCount = all.length + archivedFiles.length;

	renderHero(parent, {
		heading: 'ARCHIVE',
		subtitle: `${all.length} arşivlenmiş not${archivedFiles.length > 0 ? ` · ${archivedFiles.length} dosya` : ''} · Aktif çalışma alanında gizli`,
	});

	let resultsWrap!: HTMLDivElement;

	const renderResults = (rawQuery: string): void => {
		resultsWrap.empty();
		const q = rawQuery.trim().toLowerCase();
		const items = all.filter((a) => {
			if (!q) return true;
			return (
				a.basename.toLowerCase().includes(q) ||
				(a.areaLink ?? '').toLowerCase().includes(q)
			);
		});
		const files = archivedFiles.filter((f) => {
			if (!q) return true;
			return (
				f.name.toLowerCase().includes(q) ||
				f.extension.toLowerCase().includes(q) ||
				(f.subpath ?? '').toLowerCase().includes(q)
			);
		});

		if (items.length === 0 && files.length === 0) {
			renderEmptyState(resultsWrap, {
				title: totalArchiveCount === 0 ? 'Arşiv boş' : 'Aramaya uyan kayıt yok',
				description:
					totalArchiveCount === 0
						? 'Tamamlanan projeler, eski notlar ve rafa kalkan fikirler silinmeden burada saklanır.'
						: 'Farklı bir anahtar kelime dene.',
			});
			return;
		}

		const list = resultsWrap.createDiv({ cls: 'para-agenda-list' });
		for (const item of items) {
			const isProjectFolder =
				item.parent.endsWith(`/${item.basename}`) ||
				item.parent === item.basename;
			const row = list.createDiv({ cls: 'para-para-row' });
			const main = row.createDiv({ cls: 'para-para-main' });
			const titleBtn = main.createEl('button', {
				cls: 'para-agenda-title',
				text: item.basename,
				attr: { type: 'button', title: `${item.path} (Ctrl+Alt+Tık: yan bölme)` },
			});
			bindOpenFileHandlers(titleBtn, plugin.app, item.path);
			const statusLabel = item.status === 'dropped' ? 'İptal' : 'Tamamlandı';
			const meta = [
				isProjectFolder ? 'Proje' : 'Not',
				statusLabel,
				item.archived ? `Arşiv ${item.archived}` : undefined,
				item.areaLink,
			]
				.filter(Boolean)
				.join(' · ');
			main.createDiv({ cls: 'para-agenda-sub', text: meta });

			const actions = row.createDiv({ cls: 'para-inbox-actions' });
			const restoreBtn = actions.createEl('button', {
				cls: 'para-btn para-btn-sm para-btn-ghost',
				text: 'Geri yükle',
				attr: { type: 'button' },
			});
			restoreBtn.addEventListener('click', () => {
				const f = getFile(plugin.app, item.path);
				if (!f) return;
				void plugin.actions.restoreFromArchive(f, isProjectFolder).then(() => {
					new Notice(
						isProjectFolder
							? `Projeye geri yüklendi: ${item.basename}`
							: `Inbox'a geri yüklendi: ${item.basename}`,
					);
				});
			});
		}

		for (const att of files) {
			renderAttachmentRow(list, plugin, att, {
				metaParts: [att.subpath],
				renderExtraActions: (actions) => {
					const restoreBtn = actions.createEl('button', {
						cls: 'para-btn para-btn-sm para-btn-ghost',
						text: "Resources'a al",
						attr: { type: 'button' },
					});
					restoreBtn.addEventListener('click', () => {
						const f = getFile(plugin.app, att.path);
						if (!f) return;
						const target = rootFolderFor('resource', plugin.settings.folders);
						void plugin.actions
							.moveAttachmentToFolder(
								f,
								target,
								`Arşivden çıkarıldı: ${att.name}`,
							)
							.then(() => new Notice(`Resources'a taşındı: ${att.name}`));
					});
				},
			});
		}
	};

	if (totalArchiveCount > 0 || query.trim().length > 0) {
		renderSearchBox(parent, {
			value: query,
			placeholder: 'Arşivde ara…',
			ariaLabel: 'Arşivde ara',
			onInput: (next) => {
				onQueryChange(next);
				renderResults(next);
			},
		});
	}

	resultsWrap = parent.createDiv();
	renderResults(query);

	const activeCount = activeProjects(snap).length;
	if (activeCount > 0) {
		parent.createDiv({
			cls: 'para-shortcut-hint',
			text: `${activeCount} aktif proje çalışma alanında görünüyor.`,
		});
	}
}

// ---------------------------------------------------------------------------
// Helpers

export function renderSearchBox(
	parent: HTMLElement,
	options: {
		value: string;
		placeholder: string;
		ariaLabel: string;
		onInput: (value: string) => void;
	},
): HTMLInputElement {
	const box = parent.createDiv({ cls: 'para-search-box' });
	const icon = box.createSpan({
		cls: 'para-search-box-icon',
		attr: { 'aria-hidden': 'true' },
	});
	setIcon(icon, 'search');

	const input = box.createEl('input', {
		cls: 'para-search-box-input',
		attr: {
			type: 'text',
			placeholder: options.placeholder,
			'aria-label': options.ariaLabel,
		},
	});
	input.value = options.value;

	const clearBtn = box.createEl('button', {
		cls: options.value
			? 'para-search-box-clear'
			: 'para-search-box-clear is-hidden',
		attr: {
			type: 'button',
			'aria-label': 'Aramayı temizle',
			title: 'Temizle',
		},
	});
	setIcon(clearBtn, 'x');

	const notify = (): void => {
		clearBtn.toggleClass('is-hidden', input.value.length === 0);
		options.onInput(input.value);
	};

	input.addEventListener('input', notify);
	clearBtn.addEventListener('click', () => {
		input.value = '';
		notify();
		input.focus();
	});
	box.addEventListener('click', (evt) => {
		if (evt.target === box || icon.contains(evt.target as Node)) {
			input.focus();
		}
	});

	return input;
}

function getFile(app: App, path: string): TFile | null {
	const f = app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) return f;
	new Notice('Dosya bulunamadı.');
	return null;
}

import { App, Notice, setIcon, TFile } from 'obsidian';
import { dateBoundsForRange } from '../../data/focusMap';
import { rootFolderFor } from '../../data/paths';
import {
	activeProjects,
	areas,
	attachmentsInArea,
	attachmentsInPara,
	implicitAreaNames,
	openTasksOf,
	projectsInArea,
	resourcesInArea,
	spentInProjects,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { ContainerItem } from '../../types';
import { todayISO } from '../../utils/dates';
import { formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers, openVaultFile } from '../../utils/openFile';
import { renderAttachmentRow } from './attachmentRow';
import { renderEmptyState, renderHero } from './hero';

/**
 * Clean hairline views for the three foundational PARA buckets:
 * Areas, Resources, and Archive. Search inputs filter results in-place
 * so typing never drops input focus or IME composition state.
 */

// ---------------------------------------------------------------------------
// AREAS.

export function renderAreasView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
): void {
	const today = todayISO();
	const weekBounds = dateBoundsForRange('week', today);
	const areaNotes = areas(snap);
	const implicitNames = implicitAreaNames(snap);
	const activeCount = activeProjects(snap).length;

	renderHero(parent, {
		heading: 'AREAS',
		subtitle: `${areaNotes.length} sorumluluk alanı · ${implicitNames.length > 0 ? `${implicitNames.length} örtük alan · ` : ''}${activeCount} aktif proje`,
	});

	renderQuickCreateBar(parent, {
		icon: 'layers',
		placeholder: 'Yeni sorumluluk alanı ekle (ör. Sağlık, Finans, Ürün)…',
		buttonLabel: 'Alan ekle',
		onSubmit: async (name) => {
			const file = await plugin.actions.createContainer('area', name);
			new Notice(`Alan oluşturuldu: ${name}`);
			plugin.openAreaDetail(file.path);
		},
	});

	if (areaNotes.length === 0 && implicitNames.length === 0) {
		renderEmptyState(parent, {
			title: 'Henüz alan tanımlı değil',
			description:
				'Sürekli belirli bir standartta tuttuğun yaşam ve iş sorumluluklarını (Sağlık, Finans, İş vb.) buraya ekleyerek projelerini bağlayabilirsin.',
		});
		return;
	}

	const list = parent.createDiv({ cls: 'para-agenda-list' });

	for (const area of areaNotes) {
		const linkedProjects = projectsInArea(snap, { path: area.path, name: area.basename }, false);
		const linkedResources = resourcesInArea(snap, { path: area.path, name: area.basename });
		const weekSpent = spentInProjects(
			snap,
			linkedProjects.map((p) => p.path),
			weekBounds,
		);
		renderAreaRow(list, plugin, snap, area, linkedProjects, linkedResources.length, weekSpent);
	}

	for (const name of implicitNames) {
		const linkedProjects = projectsInArea(snap, { name }, false);
		const linkedResources = resourcesInArea(snap, { name });
		const weekSpent = spentInProjects(
			snap,
			linkedProjects.map((p) => p.path),
			weekBounds,
		);
		const block = list.createDiv({ cls: 'para-area-block' });
		const row = block.createDiv({ cls: 'para-para-row' });
		const main = row.createDiv({ cls: 'para-para-main' });
		const titleBtn = main.createEl('button', {
			cls: 'para-agenda-title',
			text: name,
			attr: { type: 'button', title: 'Alan sayfasını aç' },
		});
		titleBtn.addEventListener('click', () => {
			plugin.openAreaDetail(`implicit:${name}`);
		});
		const metaParts = [
			`${linkedProjects.length} proje`,
			linkedResources.length > 0 ? `${linkedResources.length} kaynak` : undefined,
			weekSpent > 0 ? `Bu hafta ${formatMinutes(weekSpent)}` : undefined,
			'Örtük alan',
		].filter(Boolean);
		main.createDiv({ cls: 'para-agenda-sub', text: metaParts.join(' · ') });

		const actions = row.createDiv({ cls: 'para-inbox-actions' });
		const openAreaBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm',
			text: 'Alanı aç',
			attr: { type: 'button' },
		});
		openAreaBtn.addEventListener('click', () => {
			plugin.openAreaDetail(`implicit:${name}`);
		});
		const createBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Not oluştur',
			attr: { type: 'button' },
		});
		createBtn.addEventListener('click', () => {
			createBtn.disabled = true;
			void plugin.actions.createContainer('area', name).then((file) => {
				new Notice(`Alan notu oluşturuldu: ${name}`);
				plugin.openAreaDetail(file.path);
			});
		});
	}
}

function renderAreaRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	area: ContainerItem,
	linkedProjects: ContainerItem[],
	resourceCount: number,
	weekSpent: number,
): void {
	const activeCount = linkedProjects.filter((p) => p.status === 'active').length;
	const block = parent.createDiv({ cls: 'para-area-block' });
	const row = block.createDiv({ cls: 'para-para-row' });
	const main = row.createDiv({ cls: 'para-para-main' });
	const titleRow = main.createDiv({ cls: 'para-inbox-meta' });
	const titleBtn = titleRow.createEl('button', {
		cls: 'para-agenda-title',
		text: area.basename,
		attr: { type: 'button', title: 'Alan komuta sayfasını aç (Ctrl+Tık: notu aç)' },
	});
	titleBtn.addEventListener('click', (evt) => {
		if (evt.metaKey || evt.ctrlKey) {
			void openVaultFile(plugin.app, area.path, evt);
			return;
		}
		plugin.openAreaDetail(area.path);
	});
	if (activeCount === 0) {
		titleRow.createSpan({ cls: 'para-chip para-chip-muted', text: 'Aktif proje yok' });
	}
	if (weekSpent > 0) {
		titleRow.createSpan({ cls: 'para-chip', text: formatMinutes(weekSpent) });
	}

	if (area.standard) {
		main.createDiv({ cls: 'para-agenda-sub', text: area.standard });
	}
	const areaFilesCount = attachmentsInArea(
		snap,
		area.basename,
		linkedProjects
			.map((p) => p.parent)
			.filter((f) => f && f !== area.parent),
	).length;
	main.createDiv({
		cls: 'para-meta-text',
		text: `${activeCount} aktif proje · ${linkedProjects.length} toplam · ${resourceCount} kaynak${areaFilesCount > 0 ? ` · ${areaFilesCount} dosya` : ''}`,
	});

	const actions = row.createDiv({ cls: 'para-inbox-actions' });
	const detailBtn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm',
		text: 'Detay',
		attr: { type: 'button' },
	});
	detailBtn.addEventListener('click', () => {
		plugin.openAreaDetail(area.path);
	});
	const openBtn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Notu aç',
		attr: { type: 'button' },
	});
	bindOpenFileHandlers(openBtn, plugin.app, area.path);

	if (linkedProjects.length > 0) {
		const pills = block.createDiv({ cls: 'para-area-projects' });
		for (const p of linkedProjects) {
			const openCount = openTasksOf(snap, p.path).length;
			const pill = pills.createEl('button', {
				cls: 'para-chip para-chip-btn',
				text: `${p.basename} (${openCount})`,
				attr: { type: 'button' },
			});
			pill.addEventListener('click', () => plugin.openProjectDetail(p.path));
		}
	}
}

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

function renderQuickCreateBar(
	parent: HTMLElement,
	options: {
		icon: string;
		placeholder: string;
		buttonLabel: string;
		onSubmit: (name: string) => Promise<void>;
	},
): void {
	const bar = parent.createDiv({ cls: 'para-capture-bar' });
	const leadIcon = bar.createSpan({
		cls: 'para-capture-icon',
		attr: { 'aria-hidden': 'true' },
	});
	setIcon(leadIcon, options.icon);

	const input = bar.createEl('input', {
		cls: 'para-capture-input',
		attr: { type: 'text', placeholder: options.placeholder },
	});
	const btn = bar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-crimson para-capture-btn',
		attr: { type: 'button' },
	});
	const icon = btn.createSpan({ cls: 'para-btn-icon' });
	setIcon(icon, 'plus');
	btn.createSpan({ text: options.buttonLabel });

	bar.addEventListener('click', (evt) => {
		if (evt.target === bar || leadIcon.contains(evt.target as Node)) {
			input.focus();
		}
	});

	const submit = async (): Promise<void> => {
		const value = input.value.trim();
		if (!value) {
			input.focus();
			return;
		}
		btn.disabled = true;
		input.disabled = true;
		try {
			await options.onSubmit(value);
			input.value = '';
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Oluşturulamadı: ${msg}`);
		} finally {
			btn.disabled = false;
			input.disabled = false;
			input.focus();
		}
	};

	btn.addEventListener('click', () => {
		void submit();
	});
	input.addEventListener('keydown', (evt: KeyboardEvent) => {
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void submit();
		}
	});
}

function getFile(app: App, path: string): TFile | null {
	const f = app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) return f;
	new Notice('Dosya bulunamadı.');
	return null;
}

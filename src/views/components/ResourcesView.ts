import { App, Menu, Notice, setIcon, TFile } from 'obsidian';
import {
	compareByDistill,
	DISTILL_LABELS,
	nextDistillStage,
} from '../../data/resurface';
import {
	allAreaNames,
	areas,
	attachmentsInPara,
	projects,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { AttachmentItem, ContainerItem, DistillStage } from '../../types';
import { AreaPickerModal } from '../../ui/AreaPickerModal';
import { NewProjectModal } from '../../ui/NewProjectModal';
import { extractExcerpt } from '../../utils/excerpt';
import { bindOpenFileHandlers, openVaultFile } from '../../utils/openFile';
import { renderAttachmentRow } from './attachmentRow';
import { renderEmptyState, renderHero } from './hero';
import { renderSearchBox } from './ParaListView';

export interface ResourcesViewState {
	query: string;
	distill: DistillStage | 'all' | 'files';
	/** `'all'`, `'none'` (unlinked), or exact area name (case-insensitive match). */
	area: string;
	groupByArea: boolean;
}

/**
 * Dedicated `RESOURCES.` command screen implementing Tiago Forte's reference
 * layer properly:
 * - Persistent filters (`distill` stage + `Area` + live text search)
 * - Flat list OR grouped-by-Area view (headers jump to `AreaDetailView`)
 * - Direct Area assignment/unlinking from the list
 * - CODE Distill stage cycling (`Ham` -> `Özetlendi` -> `Çekirdek`)
 * - Backlink usage indicator (`X projede kullanılıyor` via `resolvedLinks`)
 * - Non-destructive "Projede kullan" (starts a new project referencing the
 *   resource while keeping it in `3 Resources/`) vs destructive "Proje yap"
 * - Excerpt preview + split-pane open (`Yana aç`) + right-click context menu.
 */
export function renderResourcesView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	state: ResourcesViewState,
	onStateChange: (patch: Partial<ResourcesViewState>) => void,
	onQueryOnly: (q: string) => void,
): void {
	const all = snap.containers
		.filter((c) => c.para === 'resource')
		.sort(compareByDistill);
	const resourceFiles = attachmentsInPara(snap, 'resource');
	const totalResources = all.length + resourceFiles.length;
	const areaNames = allAreaNames(snap);
	const realAreaByName = new Map(
		areas(snap).map((a) => [a.basename.toLowerCase(), a.path]),
	);
	const usageMap = computeProjectUsageMap(plugin.app, snap);

	const coreCount = all.filter((r) => r.distill === 'evergreen').length;
	const sumCount = all.filter((r) => r.distill === 'summary').length;
	const rawCount = all.filter((r) => (r.distill ?? 'raw') === 'raw').length;
	const unlinkedCount = all.filter((r) => !r.areaLink?.trim()).length;

	renderHero(parent, {
		heading: 'RESOURCES',
		subtitle: `${all.length} not${resourceFiles.length > 0 ? ` · ${resourceFiles.length} dosya` : ''} · ${coreCount} çekirdek · ${sumCount} özetlendi · ${unlinkedCount} alansız`,
	});

	// Smart Quick-Create Bar (title + optional Area + initial Distill stage)
	renderCreateResourceBar(parent, plugin, areaNames, state);

	// Toolbar: Distill filter pills with live counts + Area dropdown + Group toggle
	if (totalResources > 0 || state.query.trim().length > 0 || state.area !== 'all' || state.distill !== 'all') {
		const toolbar = parent.createDiv({ cls: 'para-resource-toolbar' });

		const pills = toolbar.createDiv({ cls: 'para-preset-bar' });
		const filterDefs: Array<{ id: DistillStage | 'all' | 'files'; label: string; count: number }> = [
			{ id: 'all', label: 'Tümü', count: totalResources },
			{ id: 'evergreen', label: 'Çekirdek', count: coreCount },
			{ id: 'summary', label: 'Özetlendi', count: sumCount },
			{ id: 'raw', label: 'Ham', count: rawCount },
			{ id: 'files', label: 'Dosyalar', count: resourceFiles.length },
		];
		for (const def of filterDefs) {
			const b = pills.createEl('button', {
				cls:
					state.distill === def.id
						? 'para-preset-pill para-preset-pill-active'
						: 'para-preset-pill',
				text: `${def.label} (${def.count})`,
				attr: { type: 'button' },
			});
			b.addEventListener('click', () => {
				onStateChange({ distill: def.id });
			});
		}

		const rightControls = toolbar.createDiv({ cls: 'para-resource-controls' });

		// Area filter dropdown
		const areaSelect = rightControls.createEl('select', {
			cls: 'para-select-mini',
			attr: { 'aria-label': 'Alana göre filtrele' },
		});
		areaSelect.createEl('option', { value: 'all', text: 'Tüm alanlar' });
		areaSelect.createEl('option', {
			value: 'none',
			text: `Alansız (${unlinkedCount})`,
		});
		for (const name of areaNames) {
			const count = all.filter(
				(r) => (r.areaLink ?? '').trim().toLowerCase() === name.toLowerCase(),
			).length;
			if (count > 0 || state.area.toLowerCase() === name.toLowerCase()) {
				areaSelect.createEl('option', {
					value: name,
					text: `${name} (${count})`,
				});
			}
		}
		areaSelect.value = state.area;
		areaSelect.addEventListener('change', () => {
			onStateChange({ area: areaSelect.value });
		});

		// Flat / Grouped toggle
		const groupToggle = rightControls.createEl('button', {
			cls: state.groupByArea
				? 'para-btn para-btn-sm para-btn-selected'
				: 'para-btn para-btn-sm para-btn-ghost',
			attr: {
				type: 'button',
				title: state.groupByArea ? 'Düz listeye geç' : 'Alana göre grupla',
			},
		});
		const gIcon = groupToggle.createSpan({ cls: 'para-btn-icon' });
		setIcon(gIcon, state.groupByArea ? 'layers' : 'list');
		groupToggle.createSpan({ text: state.groupByArea ? 'Alana göre' : 'Liste' });
		groupToggle.addEventListener('click', () => {
			onStateChange({ groupByArea: !state.groupByArea });
		});
	}

	let resultsWrap!: HTMLDivElement;

	const renderResults = (rawQuery: string): void => {
		resultsWrap.empty();
		const q = rawQuery.trim().toLowerCase();
		const filtered =
			state.distill === 'files'
				? []
				: all.filter((r) => {
						if (state.distill !== 'all' && (r.distill ?? 'raw') !== state.distill) {
							return false;
						}
						if (state.area === 'none' && r.areaLink?.trim()) {
							return false;
						}
						if (
							state.area !== 'all' &&
							state.area !== 'none' &&
							(r.areaLink ?? '').trim().toLowerCase() !== state.area.toLowerCase()
						) {
							return false;
						}
						if (!q) return true;
						return (
							r.basename.toLowerCase().includes(q) ||
							(r.areaLink ?? '').toLowerCase().includes(q)
						);
					});

		const filteredFiles =
			state.distill === 'all' || state.distill === 'files'
				? resourceFiles.filter((f) => {
						const topFolder = f.subpath?.split('/')[0] ?? '';
						if (state.area === 'none' && topFolder) return false;
						if (
							state.area !== 'all' &&
							state.area !== 'none' &&
							topFolder.toLowerCase() !== state.area.toLowerCase()
						) {
							return false;
						}
						if (!q) return true;
						return (
							f.name.toLowerCase().includes(q) ||
							f.extension.toLowerCase().includes(q) ||
							(f.subpath ?? '').toLowerCase().includes(q)
						);
					})
				: [];

		if (filtered.length === 0 && filteredFiles.length === 0) {
			renderEmptyState(resultsWrap, {
				title: totalResources === 0 ? 'Henüz kaynak yok' : 'Filtreye uyan kaynak yok',
				description:
					totalResources === 0
						? "Gelecekte işine yarayacak notlar, PDF'ler ve görseller burada birikir. Alan bağlayıp projelerde tekrar kullanabilirsin."
						: 'Arama metnini veya alan/damıtma filtresini temizleyerek tekrar dene.',
			});
			return;
		}

		const renderFileItem = (list: HTMLElement, att: AttachmentItem): void => {
			renderAttachmentRow(list, plugin, att, {
				metaParts: [att.subpath],
				usedInProjects: usageMap.get(att.path) ?? 0,
				renderExtraActions: (actions) => {
					const useBtn = actions.createEl('button', {
						cls: 'para-btn para-btn-sm',
						text: 'Projede kullan',
						attr: { type: 'button', title: 'Bu dosyayı referans alan yeni proje başlat' },
					});
					useBtn.addEventListener('click', () => {
						const areaGuess = att.subpath?.split('/')[0];
						new NewProjectModal(plugin.app, plugin, {
							initialArea: areaGuess,
							initialLinks: [{ path: att.path, basename: att.name }],
						}).open();
					});
				},
			});
		};

		if (state.groupByArea && state.area === 'all') {
			const groups = new Map<string, { notes: ContainerItem[]; files: AttachmentItem[] }>();
			const ensureBucket = (key: string) => {
				let b = groups.get(key);
				if (!b) {
					b = { notes: [], files: [] };
					groups.set(key, b);
				}
				return b;
			};
			for (const res of filtered) {
				ensureBucket(res.areaLink?.trim() || '__none__').notes.push(res);
			}
			for (const f of filteredFiles) {
				const topFolder = f.subpath?.split('/')[0]?.trim() || '__none__';
				ensureBucket(topFolder).files.push(f);
			}
			const orderedKeys = [...groups.keys()].sort((a, b) => {
				if (a === '__none__') return 1;
				if (b === '__none__') return -1;
				return a.localeCompare(b);
			});

			for (const key of orderedKeys) {
				const bucket = groups.get(key)!;
				const count = bucket.notes.length + bucket.files.length;
				const section = resultsWrap.createDiv({ cls: 'para-group' });
				const head = section.createDiv({ cls: 'para-group-head para-group-head-split' });
				const left = head.createDiv({ cls: 'para-group-head-left' });
				if (key === '__none__') {
					left.createSpan({ cls: 'para-label', text: 'Alansız (genel havuz)' });
				} else {
					const areaBtn = left.createEl('button', {
						cls: 'para-group-area-btn',
						text: key,
						attr: { type: 'button', title: `${key} alan sayfasını aç` },
					});
					areaBtn.addEventListener('click', () => {
						const path = realAreaByName.get(key.toLowerCase());
						plugin.openAreaDetail(path ?? `implicit:${key}`);
					});
				}
				left.createSpan({ cls: 'para-badge', text: String(count) });

				const list = section.createDiv({ cls: 'para-agenda-list' });
				for (const res of bucket.notes) {
					renderResourceRow(list, plugin, res, usageMap.get(res.path) ?? 0);
				}
				for (const f of bucket.files) {
					renderFileItem(list, f);
				}
			}
			return;
		}

		const list = resultsWrap.createDiv({ cls: 'para-agenda-list' });
		for (const res of filtered) {
			renderResourceRow(list, plugin, res, usageMap.get(res.path) ?? 0);
		}
		for (const f of filteredFiles) {
			renderFileItem(list, f);
		}
	};

	if (totalResources > 0 || state.query.trim().length > 0) {
		renderSearchBox(parent, {
			value: state.query,
			placeholder: 'Kaynak notu, PDF, görsel veya alan ara…',
			ariaLabel: 'Kaynak ara',
			onInput: (next) => {
				onQueryOnly(next);
				renderResults(next);
			},
		});
	}

	resultsWrap = parent.createDiv();
	renderResults(state.query);
}

function renderCreateResourceBar(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	areaNames: string[],
	state: ResourcesViewState,
): void {
	const bar = parent.createDiv({ cls: 'para-add-task-bar' });
	const icon = bar.createSpan({ cls: 'para-capture-icon', attr: { 'aria-hidden': 'true' } });
	setIcon(icon, 'book-open');

	const input = bar.createEl('input', {
		cls: 'para-capture-input para-add-task-title',
		attr: {
			type: 'text',
			placeholder: 'Yeni kaynak notu ekle…',
			'aria-label': 'Yeni kaynak notu başlığı',
		},
	});

	const areaSelect = bar.createEl('select', {
		cls: 'para-select-mini',
		attr: { 'aria-label': 'Kaynak alanı' },
	});
	areaSelect.createEl('option', { value: '', text: 'Alansız' });
	for (const name of areaNames) {
		areaSelect.createEl('option', { value: name, text: name });
	}
	if (state.area !== 'all' && state.area !== 'none') {
		areaSelect.value = state.area;
	}

	const distillSelect = bar.createEl('select', {
		cls: 'para-select-mini',
		attr: { 'aria-label': 'Damıtma aşaması' },
	});
	distillSelect.createEl('option', { value: 'raw', text: 'Ham' });
	distillSelect.createEl('option', { value: 'summary', text: 'Özetlendi' });
	distillSelect.createEl('option', { value: 'evergreen', text: 'Çekirdek' });
	if (state.distill !== 'all') {
		distillSelect.value = state.distill;
	}

	const btn = bar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-crimson para-capture-btn',
		attr: { type: 'button' },
	});
	const bIcon = btn.createSpan({ cls: 'para-btn-icon' });
	setIcon(bIcon, 'plus');
	btn.createSpan({ text: 'Kaynak ekle' });

	const submit = async (): Promise<void> => {
		const value = input.value.trim();
		if (!value) {
			input.focus();
			return;
		}
		btn.disabled = true;
		input.disabled = true;
		try {
			const selectedArea = areaSelect.value || undefined;
			const selectedDistill = distillSelect.value as DistillStage;
			await plugin.actions.createContainer(
				'resource',
				value,
				selectedArea,
				selectedDistill,
			);
			input.value = '';
			new Notice(
				selectedArea
					? `Kaynak oluşturuldu → ${selectedArea}`
					: `Kaynak oluşturuldu: ${value}`,
			);
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Oluşturulamadı: ${msg}`);
		} finally {
			btn.disabled = false;
			input.disabled = false;
			input.focus();
		}
	};

	btn.addEventListener('click', () => void submit());
	input.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void submit();
		}
	});
}

function renderResourceRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	res: ContainerItem,
	usedInProjects: number,
): void {
	const row = parent.createDiv({ cls: 'para-para-row para-resource-row' });
	row.addEventListener('contextmenu', (evt) => {
		showResourceContextMenu(evt, plugin, res);
	});

	const main = row.createDiv({ cls: 'para-para-main' });
	const titleLine = main.createDiv({ cls: 'para-inbox-meta' });
	const titleBtn = titleLine.createEl('button', {
		cls: 'para-agenda-title',
		text: res.basename,
		attr: { type: 'button', title: `${res.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, res.path);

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

	const areaChip = titleLine.createEl('button', {
		cls: res.areaLink
			? 'para-chip para-chip-btn'
			: 'para-chip para-chip-btn para-chip-muted',
		text: res.areaLink ? res.areaLink : '+ Alan',
		attr: { type: 'button', title: 'Sorumluluk alanını bağla veya değiştir' },
	});
	areaChip.addEventListener('click', () => {
		const f = getFile(plugin.app, res.path);
		if (!f) return;
		new AreaPickerModal(plugin.app, plugin, async (areaName) => {
			await plugin.actions.setContainerArea(f, areaName);
		}).open();
	});

	if (usedInProjects > 0) {
		titleLine.createSpan({
			cls: 'para-chip para-chip-ok',
			text: `${usedInProjects} projede`,
		});
	}

	const excerptEl = main.createDiv({ cls: 'para-resource-excerpt' });
	void fillResourceExcerpt(plugin.app, res.path, excerptEl);

	const actions = row.createDiv({ cls: 'para-inbox-actions' });
	const splitBtn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Yana aç',
		attr: { type: 'button', title: 'Yan bölmede aç' },
	});
	splitBtn.addEventListener('click', (evt) => {
		void openVaultFile(plugin.app, res.path, evt, 'split');
	});

	const projBtn = actions.createEl('button', {
		cls: 'para-btn para-btn-sm',
		text: 'Projede kullan',
		attr: { type: 'button', title: 'Bu kaynağı referans alan yeni bir proje başlat' },
	});
	projBtn.addEventListener('click', () => {
		new NewProjectModal(plugin.app, plugin, {
			initialArea: res.areaLink,
			initialLinks: [{ path: res.path, basename: res.basename }],
			onCreated: (file) => plugin.openProjectDetail(file.path),
		}).open();
	});

	const moreBtn = actions.createEl('button', {
		cls: 'para-agenda-play para-row-more',
		attr: { type: 'button', 'aria-label': 'Kaynak menüsü', title: 'Daha fazla işlem' },
	});
	setIcon(moreBtn, 'more-horizontal');
	moreBtn.addEventListener('click', (evt) => {
		showResourceContextMenu(evt, plugin, res);
	});
}

function showResourceContextMenu(
	evt: MouseEvent,
	plugin: ParaCommandPlugin,
	res: ContainerItem,
): void {
	evt.preventDefault();
	evt.stopPropagation();

	const menu = new Menu();
	const f = getFile(plugin.app, res.path);

	menu.addItem((item) =>
		item
			.setTitle('Notu yeni sekmede aç')
			.setIcon('file-text')
			.onClick(() => void openVaultFile(plugin.app, res.path, undefined, 'tab')),
	);
	menu.addItem((item) =>
		item
			.setTitle('Notu yan bölmede aç')
			.setIcon('columns-2')
			.onClick(() => void openVaultFile(plugin.app, res.path, undefined, 'split')),
	);

	menu.addSeparator();

	menu.addItem((item) =>
		item
			.setTitle('Bu kaynaktan yeni proje başlat')
			.setIcon('folder-plus')
			.onClick(() => {
				new NewProjectModal(plugin.app, plugin, {
					initialArea: res.areaLink,
					initialLinks: [{ path: res.path, basename: res.basename }],
					onCreated: (file) => plugin.openProjectDetail(file.path),
				}).open();
			}),
	);
	menu.addItem((item) =>
		item
			.setTitle('Bu notu projeye dönüştür')
			.setIcon('arrow-right-circle')
			.onClick(() => {
				if (!f) return;
				void plugin.actions.convertToProject(f).then(() => {
					new Notice(`Projeye dönüştürüldü: ${res.basename}`);
				});
			}),
	);
	menu.addItem((item) =>
		item
			.setTitle('Alan bağla / değiştir')
			.setIcon('layers')
			.onClick(() => {
				if (!f) return;
				new AreaPickerModal(plugin.app, plugin, async (areaName) => {
					await plugin.actions.setContainerArea(f, areaName);
				}).open();
			}),
	);

	menu.addSeparator();

	const stages: Array<{ id: DistillStage; label: string }> = [
		{ id: 'evergreen', label: 'Damıtma: Çekirdek' },
		{ id: 'summary', label: 'Damıtma: Özetlendi' },
		{ id: 'raw', label: 'Damıtma: Ham' },
	];
	for (const s of stages) {
		menu.addItem((item) =>
			item
				.setTitle(s.label)
				.setIcon('sparkles')
				.setChecked((res.distill ?? 'raw') === s.id)
				.onClick(() => {
					if (!f) return;
					void plugin.actions.setResourceDistill(f, s.id);
				}),
		);
	}

	menu.addSeparator();

	menu.addItem((item) =>
		item
			.setTitle('Arşivle')
			.setIcon('archive')
			.onClick(() => {
				if (!f) return;
				void plugin.actions.setPara(f, 'archive').then(() => {
					new Notice(`Arşivlendi: ${res.basename}`);
				});
			}),
	);

	menu.showAtMouseEvent(evt);
}

/** Counts how many active/waiting project notes link to each resource path. */
function computeProjectUsageMap(
	app: App,
	snap: ParaSnapshot,
): Map<string, number> {
	const counts = new Map<string, number>();
	const resolved = app.metadataCache.resolvedLinks;
	if (!resolved) return counts;
	const activePaths = new Set(
		projects(snap)
			.filter((p) => p.status === 'active' || p.status === 'waiting')
			.map((p) => p.path),
	);
	for (const projPath of activePaths) {
		const targets = resolved[projPath];
		if (!targets) continue;
		for (const targetPath of Object.keys(targets)) {
			counts.set(targetPath, (counts.get(targetPath) ?? 0) + 1);
		}
	}
	return counts;
}

async function fillResourceExcerpt(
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
		const excerpt = extractExcerpt(content, 130);
		if (excerpt) {
			target.setText(excerpt);
		} else {
			target.remove();
		}
	} catch {
		if (target.isConnected) target.remove();
	}
}

function getFile(app: App, path: string): TFile | null {
	const f = app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) return f;
	new Notice('Dosya bulunamadı.');
	return null;
}

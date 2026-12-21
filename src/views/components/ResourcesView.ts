import { App, Menu, Notice, setIcon, TFile } from 'obsidian';
import { joinPath, rootFolderFor } from '../../data/paths';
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
import { ProjectPickerModal } from '../../ui/ProjectPickerModal';
import { extractExcerpt } from '../../utils/excerpt';
import {
	classifyAttachmentFormat,
	formatFileSize,
	iconForExtension,
	isImageExtension,
} from '../../utils/format';
import { bindOpenFileHandlers, openVaultFile } from '../../utils/openFile';
import { renderEmptyState, renderHero } from './hero';
import { renderSearchBox } from './ParaListView';
import {
	renderResourceWidgetStrip,
	type ResourceFormatFilter,
} from './resourceWidgets';

export type ResourceViewLayout = 'list' | 'grid';

export interface ResourcesViewState {
	query: string;
	format: ResourceFormatFilter;
	distill: DistillStage | 'all';
	/** `'all'`, `'none'` (unlinked), or exact area name (case-insensitive match). */
	area: string;
	groupByArea: boolean;
	layout: ResourceViewLayout;
}

/**
 * Multi-format `RESOURCES.` knowledge & asset command center:
 * - 4 live Canvas 2D Dot-Matrix telemetry widgets (Format mix, Distill %, Project impact, Area coverage)
 * - Dual Create + File Upload bar with full-screen OS drag-and-drop binary import
 * - Separate orthogonal Format (`Tümü / Notlar / PDF & belge / Görseller / Tablo & medya`)
 *   and Distill maturity (`Çekirdek / Özetlendi / Ham`) filter axes
 * - List & visual Card/Gallery (`Liste / Kart`) layouts with local image thumbnails
 * - 1-click "Özet notu" companion note bridge opening PDFs/images side-by-side with a linked `para: resource` note.
 */
export function renderResourcesView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	state: ResourcesViewState,
	onStateChange: (patch: Partial<ResourcesViewState>) => void,
	onQueryOnly: (q: string) => void,
): void {
	const allNotes = snap.containers
		.filter((c) => c.para === 'resource')
		.sort(compareByDistill);
	const resourceFiles = attachmentsInPara(snap, 'resource');
	const totalResources = allNotes.length + resourceFiles.length;
	const areaNames = allAreaNames(snap);
	const realAreaByName = new Map(
		areas(snap).map((a) => [a.basename.toLowerCase(), a.path]),
	);
	const usageMap = computeProjectUsageMap(plugin.app, snap);
	const companionMap = computeCompanionNoteMap(plugin.app, allNotes, resourceFiles);

	let docCount = 0;
	let imgCount = 0;
	let dataCount = 0;
	for (const f of resourceFiles) {
		const kind = classifyAttachmentFormat(f.extension);
		if (kind === 'doc') docCount++;
		else if (kind === 'image') imgCount++;
		else dataCount++;
	}

	const coreCount = allNotes.filter((r) => r.distill === 'evergreen').length;
	const sumCount = allNotes.filter((r) => r.distill === 'summary').length;
	const rawCount = allNotes.filter((r) => (r.distill ?? 'raw') === 'raw').length;

	const unlinkedNotes = allNotes.filter((r) => !r.areaLink?.trim()).length;
	const unlinkedFiles = resourceFiles.filter((f) => !f.subpath?.split('/')[0]?.trim()).length;
	const unlinkedTotal = unlinkedNotes + unlinkedFiles;

	renderHero(parent, {
		heading: 'RESOURCES',
		subtitle: `${allNotes.length} not · ${resourceFiles.length} dosya · ${coreCount} çekirdek · ${unlinkedTotal} alansız`,
	});

	if (plugin.settings.showDotWidgets) {
		renderResourceWidgetStrip(
			parent,
			allNotes,
			resourceFiles,
			usageMap,
			state.format,
			state.distill,
			{
				onPickFormat: (fmt) => onStateChange({ format: fmt }),
				onCycleDistill: () => {
					const order: Array<DistillStage | 'all'> = [
						'all',
						'evergreen',
						'summary',
						'raw',
					];
					const next = order[(order.indexOf(state.distill) + 1) % order.length]!;
					onStateChange({
						distill: next,
						format:
							next !== 'all' && state.format !== 'all' && state.format !== 'note'
								? 'note'
								: state.format,
					});
				},
				onPickArea: (areaName) => {
					onStateChange({
						area:
							state.area.toLowerCase() === areaName.toLowerCase()
								? 'all'
								: areaName,
					});
				},
			},
		);
	}

	// Create Note + Upload File + Drag-and-Drop Bar
	renderCreateAndImportBar(parent, plugin, areaNames, state);

	// Toolbar Axis 1: Format filter pills + Area + Layout (Liste/Kart) + Group toggle
	const hasActiveFilters =
		state.query.trim().length > 0 ||
		state.area !== 'all' ||
		state.format !== 'all' ||
		state.distill !== 'all';

	if (totalResources > 0 || hasActiveFilters) {
		const toolbar = parent.createDiv({ cls: 'para-resource-toolbar' });

		const formatPills = toolbar.createDiv({ cls: 'para-preset-bar' });
		const formatDefs: Array<{
			id: ResourceFormatFilter;
			label: string;
			count: number;
		}> = [
			{ id: 'all', label: 'Tümü', count: totalResources },
			{ id: 'note', label: 'Notlar', count: allNotes.length },
			{ id: 'doc', label: 'PDF & belge', count: docCount },
			{ id: 'image', label: 'Görseller', count: imgCount },
			{ id: 'data', label: 'Tablo & medya', count: dataCount },
		];
		for (const def of formatDefs) {
			if (def.id !== 'all' && def.id !== 'note' && def.count === 0 && state.format !== def.id) {
				continue;
			}
			const b = formatPills.createEl('button', {
				cls:
					state.format === def.id
						? 'para-preset-pill para-preset-pill-active'
						: 'para-preset-pill',
				text: `${def.label} (${def.count})`,
				attr: { type: 'button' },
			});
			b.addEventListener('click', () => {
				onStateChange({ format: def.id });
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
			text: `Alansız (${unlinkedTotal})`,
		});
		for (const name of areaNames) {
			const noteMatches = allNotes.filter(
				(r) => (r.areaLink ?? '').trim().toLowerCase() === name.toLowerCase(),
			).length;
			const fileMatches = resourceFiles.filter(
				(f) => (f.subpath?.split('/')[0] ?? '').trim().toLowerCase() === name.toLowerCase(),
			).length;
			const count = noteMatches + fileMatches;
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

		// List vs Visual Card Gallery toggle
		const layoutToggle = rightControls.createEl('button', {
			cls:
				state.layout === 'grid'
					? 'para-btn para-btn-sm para-btn-selected'
					: 'para-btn para-btn-sm para-btn-ghost',
			attr: {
				type: 'button',
				title: state.layout === 'grid' ? 'Liste görünümüne geç' : 'Kart / galeri görünümüne geç',
			},
		});
		const lIcon = layoutToggle.createSpan({ cls: 'para-btn-icon' });
		setIcon(lIcon, state.layout === 'grid' ? 'layout-grid' : 'rows-3');
		layoutToggle.createSpan({ text: state.layout === 'grid' ? 'Kart' : 'Liste' });
		layoutToggle.addEventListener('click', () => {
			onStateChange({ layout: state.layout === 'grid' ? 'list' : 'grid' });
		});

		// Flat vs Grouped-by-Area toggle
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
		setIcon(gIcon, 'layers');
		groupToggle.createSpan({ text: 'Alana göre' });
		groupToggle.addEventListener('click', () => {
			onStateChange({ groupByArea: !state.groupByArea });
		});

		// Toolbar Axis 2: Distill Maturity row (applicable when Notes are visible)
		if ((state.format === 'all' || state.format === 'note') && allNotes.length > 0) {
			const distillBar = parent.createDiv({ cls: 'para-resource-distill-bar' });
			distillBar.createSpan({ cls: 'para-label', text: 'Olgunluk:' });
			const distillDefs: Array<{
				id: DistillStage | 'all';
				label: string;
				count: number;
			}> = [
				{ id: 'all', label: 'Tüm aşamalar', count: allNotes.length },
				{ id: 'evergreen', label: 'Çekirdek', count: coreCount },
				{ id: 'summary', label: 'Özetlendi', count: sumCount },
				{ id: 'raw', label: 'Ham', count: rawCount },
			];
			for (const def of distillDefs) {
				const chip = distillBar.createEl('button', {
					cls:
						state.distill === def.id
							? 'para-chip para-chip-btn para-chip-selected'
							: 'para-chip para-chip-btn',
					text: `${def.label} (${def.count})`,
					attr: { type: 'button' },
				});
				chip.addEventListener('click', () => {
					onStateChange({ distill: def.id });
				});
			}
		}
	}

	let resultsWrap!: HTMLDivElement;

	const renderResults = (rawQuery: string): void => {
		resultsWrap.empty();
		const q = rawQuery.trim().toLowerCase();

		const showNotes = state.format === 'all' || state.format === 'note';
		const filteredNotes = !showNotes
			? []
			: allNotes.filter((r) => {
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

		const showFiles =
			state.format !== 'note' &&
			(state.format !== 'all' || state.distill === 'all');
		const filteredFiles = !showFiles
			? []
			: resourceFiles.filter((f) => {
					if (
						state.format !== 'all' &&
						classifyAttachmentFormat(f.extension) !== state.format
					) {
						return false;
					}
					const topFolder = f.subpath?.split('/')[0]?.trim() ?? '';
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
				});

		if (filteredNotes.length === 0 && filteredFiles.length === 0) {
			renderEmptyState(resultsWrap, {
				title: totalResources === 0 ? 'Henüz kaynak yok' : 'Filtreye uyan kaynak yok',
				description:
					totalResources === 0
						? "Notlarını, PDF'lerini, görsellerini ve tablolarını yukarıdan ekleyebilir veya doğrudan bu ekrana sürükleyip bırakabilirsin."
						: 'Arama metnini, format sekmesini veya olgunluk/alan filtresini sıfırlayarak tekrar dene.',
			});
			return;
		}

		const renderBucketItems = (
			host: HTMLElement,
			notes: readonly ContainerItem[],
			files: readonly AttachmentItem[],
		): void => {
			if (state.layout === 'grid') {
				const grid = host.createDiv({ cls: 'para-res-card-grid' });
				for (const res of notes) {
					renderResourceNoteCard(grid, plugin, res, usageMap.get(res.path) ?? 0);
				}
				for (const f of files) {
					renderResourceFileCard(
						grid,
						plugin,
						f,
						usageMap.get(f.path) ?? 0,
						companionMap.get(f.path),
					);
				}
				return;
			}

			const list = host.createDiv({ cls: 'para-agenda-list' });
			for (const res of notes) {
				renderResourceNoteRow(list, plugin, res, usageMap.get(res.path) ?? 0);
			}
			for (const f of files) {
				renderResourceFileRow(
					list,
					plugin,
					f,
					usageMap.get(f.path) ?? 0,
					companionMap.get(f.path),
				);
			}
		};

		if (state.groupByArea && state.area === 'all') {
			const groups = new Map<
				string,
				{ notes: ContainerItem[]; files: AttachmentItem[] }
			>();
			const ensureBucket = (key: string) => {
				let b = groups.get(key);
				if (!b) {
					b = { notes: [], files: [] };
					groups.set(key, b);
				}
				return b;
			};
			for (const res of filteredNotes) {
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
				const head = section.createDiv({
					cls: 'para-group-head para-group-head-split',
				});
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
				renderBucketItems(section, bucket.notes, bucket.files);
			}
			return;
		}

		renderBucketItems(resultsWrap, filteredNotes, filteredFiles);
	};

	if (totalResources > 0 || state.query.trim().length > 0) {
		renderSearchBox(parent, {
			value: state.query,
			placeholder: 'Not, PDF, görsel, uzantı (.pdf, .png, .xlsx) veya alan ara…',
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

// ---------------------------------------------------------------------------
// Dual Create Note + Binary Import / OS Drag-and-Drop Bar

function renderCreateAndImportBar(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	areaNames: string[],
	state: ResourcesViewState,
): void {
	const bar = parent.createDiv({ cls: 'para-add-task-bar para-res-create-bar' });
	const icon = bar.createSpan({
		cls: 'para-capture-icon',
		attr: { 'aria-hidden': 'true' },
	});
	setIcon(icon, 'book-open');

	const input = bar.createEl('input', {
		cls: 'para-capture-input para-add-task-title',
		attr: {
			type: 'text',
			placeholder: 'Yeni kaynak notu ekle veya PDF/görsel sürükle…',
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

	const hiddenFileInput = bar.createEl('input', {
		cls: 'is-hidden',
		attr: {
			type: 'file',
			multiple: 'multiple',
			'aria-hidden': 'true',
		},
	});

	const uploadBtn = bar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: {
			type: 'button',
			title: 'Bilgisayardan PDF, görsel, tablo veya belge yükle',
		},
	});
	const upIcon = uploadBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(upIcon, 'upload');
	uploadBtn.createSpan({ text: 'Dosya ekle' });

	const addNoteBtn = bar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-crimson para-capture-btn',
		attr: { type: 'button' },
	});
	const bIcon = addNoteBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(bIcon, 'plus');
	addNoteBtn.createSpan({ text: 'Not ekle' });

	const importFiles = async (fileList: FileList | null): Promise<void> => {
		if (!fileList || fileList.length === 0) return;
		const chosenArea = areaSelect.value || undefined;
		uploadBtn.disabled = true;
		let imported = 0;
		try {
			for (const extFile of Array.from(fileList)) {
				const buf = await extFile.arrayBuffer();
				await plugin.actions.importBinaryResource(extFile.name, buf, chosenArea);
				imported++;
			}
			new Notice(
				chosenArea
					? `${imported} dosya eklendi → ${chosenArea}`
					: `${imported} dosya Resources kütüphanesine eklendi`,
			);
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Dosya aktarılamadı: ${msg}`);
		} finally {
			uploadBtn.disabled = false;
			hiddenFileInput.value = '';
		}
	};

	uploadBtn.addEventListener('click', () => {
		hiddenFileInput.click();
	});
	hiddenFileInput.addEventListener('change', () => {
		void importFiles(hiddenFileInput.files);
	});

	// Drag-and-drop binary file import anywhere on the Resources screen
	let dragDepth = 0;
	const hasExternalFiles = (evt: DragEvent): boolean =>
		Boolean(evt.dataTransfer?.types.includes('Files'));

	parent.addEventListener('dragenter', (evt) => {
		if (!hasExternalFiles(evt)) return;
		evt.preventDefault();
		dragDepth++;
		bar.addClass('para-res-drop-active');
	});
	parent.addEventListener('dragover', (evt) => {
		if (!hasExternalFiles(evt)) return;
		evt.preventDefault();
		if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'copy';
	});
	parent.addEventListener('dragleave', (evt) => {
		if (!hasExternalFiles(evt)) return;
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) bar.removeClass('para-res-drop-active');
	});
	parent.addEventListener('drop', (evt) => {
		if (!hasExternalFiles(evt)) return;
		evt.preventDefault();
		dragDepth = 0;
		bar.removeClass('para-res-drop-active');
		void importFiles(evt.dataTransfer?.files ?? null);
	});

	const submitNote = async (): Promise<void> => {
		const value = input.value.trim();
		if (!value) {
			input.focus();
			return;
		}
		addNoteBtn.disabled = true;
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
			addNoteBtn.disabled = false;
			input.disabled = false;
			input.focus();
		}
	};

	addNoteBtn.addEventListener('click', () => void submitNote());
	input.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void submitNote();
		}
	});
}

// ---------------------------------------------------------------------------
// List Mode Rows (Notes & Multi-Format Attachments)

function renderResourceNoteRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	res: ContainerItem,
	usedInProjects: number,
): void {
	const row = parent.createDiv({ cls: 'para-para-row para-resource-row' });
	row.addEventListener('contextmenu', (evt) => {
		showResourceNoteMenu(evt, plugin, res);
	});

	const main = row.createDiv({ cls: 'para-para-main' });
	const titleLine = main.createDiv({ cls: 'para-inbox-meta' });

	const noteIcon = titleLine.createSpan({
		cls: 'para-att-icon',
		attr: { 'aria-hidden': 'true' },
	});
	setIcon(noteIcon, 'file-text');

	const titleBtn = titleLine.createEl('button', {
		cls: 'para-agenda-title',
		text: res.basename,
		attr: { type: 'button', title: `${res.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, res.path);

	renderDistillChip(titleLine, plugin, res);
	renderNoteAreaChip(titleLine, plugin, res);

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
		showResourceNoteMenu(evt, plugin, res);
	});
}

function renderResourceFileRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	att: AttachmentItem,
	usedInProjects: number,
	companionPath?: string,
): void {
	const row = parent.createDiv({ cls: 'para-para-row para-att-row para-res-file-row' });
	row.addEventListener('contextmenu', (evt) => {
		showResourceFileMenu(evt, plugin, att, companionPath);
	});

	// Optional local image thumbnail preview
	const tfile = plugin.app.vault.getAbstractFileByPath(att.path);
	if (tfile instanceof TFile && isImageExtension(att.extension)) {
		const thumbWrap = row.createEl('button', {
			cls: 'para-res-thumb-mini',
			attr: { type: 'button', title: `${att.name} önizlemesini aç` },
		});
		thumbWrap.createEl('img', {
			cls: 'para-res-thumb-img',
			attr: {
				src: plugin.app.vault.getResourcePath(tfile),
				alt: att.basename,
				loading: 'lazy',
			},
		});
		bindOpenFileHandlers(thumbWrap, plugin.app, att.path);
	}

	const main = row.createDiv({ cls: 'para-para-main' });
	const titleRow = main.createDiv({ cls: 'para-att-title-row' });

	if (!isImageExtension(att.extension)) {
		const extIcon = titleRow.createSpan({
			cls: 'para-att-icon',
			attr: { 'aria-hidden': 'true' },
		});
		setIcon(extIcon, iconForExtension(att.extension));
	}

	const titleBtn = titleRow.createEl('button', {
		cls: 'para-agenda-title',
		text: att.name,
		attr: { type: 'button', title: `${att.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, att.path);

	if (att.extension) {
		titleRow.createSpan({
			cls: `para-chip para-att-ext para-att-ext-${classifyAttachmentFormat(att.extension)}`,
			text: att.extension.toUpperCase(),
		});
	}

	renderFileAreaChip(titleRow, plugin, att);

	if (usedInProjects > 0) {
		titleRow.createSpan({
			cls: 'para-chip para-chip-ok',
			text: `${usedInProjects} projede`,
		});
	}

	const subMeta = [
		formatFileSize(att.size),
		att.subpath && att.subpath.includes('/') ? att.subpath : undefined,
		companionPath ? 'Özet notu bağlı' : undefined,
	]
		.filter(Boolean)
		.join(' · ');
	main.createDiv({ cls: 'para-agenda-sub', text: subMeta });

	const actions = row.createDiv({ cls: 'para-inbox-actions' });
	renderCompanionNoteButton(actions, plugin, att, companionPath);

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
			onCreated: (file) => plugin.openProjectDetail(file.path),
		}).open();
	});

	const moreBtn = actions.createEl('button', {
		cls: 'para-agenda-play para-row-more',
		attr: { type: 'button', 'aria-label': 'Dosya işlemleri', title: 'Daha fazla işlem' },
	});
	setIcon(moreBtn, 'more-horizontal');
	moreBtn.addEventListener('click', (evt) => {
		showResourceFileMenu(evt, plugin, att, companionPath);
	});
}

// ---------------------------------------------------------------------------
// Visual Card / Gallery Mode (`Kart`)

function renderResourceNoteCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	res: ContainerItem,
	usedInProjects: number,
): void {
	const card = parent.createDiv({ cls: 'para-res-card' });
	card.addEventListener('contextmenu', (evt) => {
		showResourceNoteMenu(evt, plugin, res);
	});

	const head = card.createDiv({ cls: 'para-res-card-head' });
	const badges = head.createDiv({ cls: 'para-inbox-meta' });
	renderDistillChip(badges, plugin, res);
	renderNoteAreaChip(badges, plugin, res);
	if (usedInProjects > 0) {
		badges.createSpan({
			cls: 'para-chip para-chip-ok',
			text: `${usedInProjects} projede`,
		});
	}

	const moreBtn = head.createEl('button', {
		cls: 'para-icon-btn',
		attr: { type: 'button', 'aria-label': 'Kaynak menüsü' },
	});
	setIcon(moreBtn, 'more-horizontal');
	moreBtn.addEventListener('click', (evt) => {
		showResourceNoteMenu(evt, plugin, res);
	});

	const titleBtn = card.createEl('button', {
		cls: 'para-res-card-title',
		text: res.basename,
		attr: { type: 'button', title: res.path },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, res.path);

	const excerptEl = card.createDiv({ cls: 'para-res-card-excerpt' });
	void fillResourceExcerpt(plugin.app, res.path, excerptEl, 160);

	const foot = card.createDiv({ cls: 'para-res-card-foot' });
	const splitBtn = foot.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Yana aç',
		attr: { type: 'button' },
	});
	splitBtn.addEventListener('click', (evt) => {
		void openVaultFile(plugin.app, res.path, evt, 'split');
	});

	const useBtn = foot.createEl('button', {
		cls: 'para-btn para-btn-sm',
		text: 'Projede kullan',
		attr: { type: 'button' },
	});
	useBtn.addEventListener('click', () => {
		new NewProjectModal(plugin.app, plugin, {
			initialArea: res.areaLink,
			initialLinks: [{ path: res.path, basename: res.basename }],
			onCreated: (file) => plugin.openProjectDetail(file.path),
		}).open();
	});
}

function renderResourceFileCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	att: AttachmentItem,
	usedInProjects: number,
	companionPath?: string,
): void {
	const card = parent.createDiv({ cls: 'para-res-card para-res-card-file' });
	card.addEventListener('contextmenu', (evt) => {
		showResourceFileMenu(evt, plugin, att, companionPath);
	});

	const fmtKind = classifyAttachmentFormat(att.extension);
	const tfile = plugin.app.vault.getAbstractFileByPath(att.path);

	// Visual media header (image preview or format emblem)
	const preview = card.createEl('button', {
		cls: `para-res-card-preview para-res-preview-${fmtKind}`,
		attr: { type: 'button', title: `${att.name} dosyasını aç` },
	});
	bindOpenFileHandlers(preview, plugin.app, att.path);

	if (tfile instanceof TFile && isImageExtension(att.extension)) {
		preview.createEl('img', {
			cls: 'para-res-card-img',
			attr: {
				src: plugin.app.vault.getResourcePath(tfile),
				alt: att.basename,
				loading: 'lazy',
			},
		});
	} else {
		const emblem = preview.createDiv({ cls: 'para-res-card-emblem' });
		const eIcon = emblem.createSpan({ cls: 'para-res-emblem-icon' });
		setIcon(eIcon, iconForExtension(att.extension));
		emblem.createSpan({
			cls: 'para-res-emblem-ext',
			text: (att.extension || 'DOSYA').toUpperCase(),
		});
	}

	const head = card.createDiv({ cls: 'para-res-card-head' });
	const badges = head.createDiv({ cls: 'para-inbox-meta' });
	if (att.extension) {
		badges.createSpan({
			cls: `para-chip para-att-ext para-att-ext-${fmtKind}`,
			text: att.extension.toUpperCase(),
		});
	}
	renderFileAreaChip(badges, plugin, att);
	if (usedInProjects > 0) {
		badges.createSpan({
			cls: 'para-chip para-chip-ok',
			text: `${usedInProjects} projede`,
		});
	}

	const moreBtn = head.createEl('button', {
		cls: 'para-icon-btn',
		attr: { type: 'button', 'aria-label': 'Dosya işlemleri' },
	});
	setIcon(moreBtn, 'more-horizontal');
	moreBtn.addEventListener('click', (evt) => {
		showResourceFileMenu(evt, plugin, att, companionPath);
	});

	const titleBtn = card.createEl('button', {
		cls: 'para-res-card-title',
		text: att.name,
		attr: { type: 'button', title: att.path },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, att.path);

	card.createDiv({
		cls: 'para-agenda-sub',
		text: [
			formatFileSize(att.size),
			companionPath ? 'Özet notu hazır' : undefined,
		]
			.filter(Boolean)
			.join(' · '),
	});

	const foot = card.createDiv({ cls: 'para-res-card-foot' });
	renderCompanionNoteButton(foot, plugin, att, companionPath);

	const useBtn = foot.createEl('button', {
		cls: 'para-btn para-btn-sm',
		text: 'Projede kullan',
		attr: { type: 'button' },
	});
	useBtn.addEventListener('click', () => {
		new NewProjectModal(plugin.app, plugin, {
			initialArea: att.subpath?.split('/')[0],
			initialLinks: [{ path: att.path, basename: att.name }],
			onCreated: (file) => plugin.openProjectDetail(file.path),
		}).open();
	});
}

// ---------------------------------------------------------------------------
// Shared Chips, Companion Note Action & Context Menus

function renderDistillChip(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	res: ContainerItem,
): void {
	const stage = res.distill ?? 'raw';
	const stageChip = parent.createEl('button', {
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
}

function renderNoteAreaChip(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	res: ContainerItem,
): void {
	const areaChip = parent.createEl('button', {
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
}

function renderFileAreaChip(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	att: AttachmentItem,
): void {
	const currentArea = att.subpath?.split('/')[0]?.trim() || '';
	const chip = parent.createEl('button', {
		cls: currentArea
			? 'para-chip para-chip-btn'
			: 'para-chip para-chip-btn para-chip-muted',
		text: currentArea || '+ Alan',
		attr: {
			type: 'button',
			title: 'Dosyayı alan klasörüne taşı veya genel havuza al',
		},
	});
	chip.addEventListener('click', () => {
		const f = getFile(plugin.app, att.path);
		if (!f) return;
		new AreaPickerModal(plugin.app, plugin, async (areaName) => {
			const resRoot = rootFolderFor('resource', plugin.settings.folders);
			const target = areaName ? joinPath(resRoot, areaName) : resRoot;
			await plugin.actions.moveAttachmentToFolder(
				f,
				target,
				areaName
					? `Kaynak alana bağlandı: ${att.name}`
					: `Kaynak genel havuza alındı: ${att.name}`,
			);
		}).open();
	});
}

function renderCompanionNoteButton(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	att: AttachmentItem,
	companionPath?: string,
): void {
	const btn = parent.createEl('button', {
		cls: companionPath
			? 'para-btn para-btn-sm para-btn-selected'
			: 'para-btn para-btn-sm para-btn-ghost',
		attr: {
			type: 'button',
			title: companionPath
				? 'Dosyayı ve bağlı özet notunu yan yana aç'
				: 'Bu dosya için para: resource özet notu oluştur ve yan yana aç',
		},
	});
	const icon = btn.createSpan({ cls: 'para-btn-icon' });
	setIcon(icon, companionPath ? 'book-open-check' : 'file-plus-2');
	btn.createSpan({ text: 'Özet notu' });

	btn.addEventListener('click', () => {
		void openOrCreateCompanionSplit(plugin, att);
	});
}

async function openOrCreateCompanionSplit(
	plugin: ParaCommandPlugin,
	att: AttachmentItem,
): Promise<void> {
	const f = getFile(plugin.app, att.path);
	if (!f) return;
	try {
		const areaGuess = att.subpath?.split('/')[0]?.trim();
		const { file: note, created } = await plugin.actions.openOrCreateCompanionNote(
			f,
			areaGuess,
		);
		await openVaultFile(plugin.app, att.path, undefined, 'tab');
		await openVaultFile(plugin.app, note.path, undefined, 'split');
		if (created) {
			new Notice(`Eşlikçi özet notu oluşturuldu: ${note.basename}`);
		}
	} catch (error) {
		const msg = error instanceof Error ? error.message : String(error);
		new Notice(`Özet notu açılamadı: ${msg}`);
	}
}

function showResourceNoteMenu(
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

function showResourceFileMenu(
	evt: MouseEvent,
	plugin: ParaCommandPlugin,
	att: AttachmentItem,
	companionPath?: string,
): void {
	evt.preventDefault();
	evt.stopPropagation();

	const f = getFile(plugin.app, att.path);
	if (!f) return;
	const folders = plugin.settings.folders;
	const menu = new Menu();

	menu.addItem((i) =>
		i
			.setTitle('Dosyayı aç')
			.setIcon(iconForExtension(att.extension))
			.onClick(() => void openVaultFile(plugin.app, att.path, evt, 'tab')),
	);
	menu.addItem((i) =>
		i
			.setTitle('Yan bölmede aç')
			.setIcon('columns-2')
			.onClick(() => void openVaultFile(plugin.app, att.path, evt, 'split')),
	);
	menu.addItem((i) =>
		i
			.setTitle(
				companionPath
					? 'Özet notuyla yan yana aç'
					: 'Eşlikçi özet notu oluştur',
			)
			.setIcon('file-plus-2')
			.onClick(() => void openOrCreateCompanionSplit(plugin, att)),
	);

	menu.addSeparator();

	menu.addItem((i) =>
		i
			.setTitle('Bu dosyadan yeni proje başlat')
			.setIcon('folder-plus')
			.onClick(() => {
				new NewProjectModal(plugin.app, plugin, {
					initialArea: att.subpath?.split('/')[0],
					initialLinks: [{ path: att.path, basename: att.name }],
					onCreated: (proj) => plugin.openProjectDetail(proj.path),
				}).open();
			}),
	);
	menu.addItem((i) =>
		i
			.setTitle('Alan bağla / değiştir…')
			.setIcon('layers')
			.onClick(() => {
				new AreaPickerModal(plugin.app, plugin, async (areaName) => {
					const resRoot = rootFolderFor('resource', folders);
					const target = areaName ? joinPath(resRoot, areaName) : resRoot;
					await plugin.actions.moveAttachmentToFolder(f, target);
				}).open();
			}),
	);
	menu.addItem((i) =>
		i
			.setTitle('Projeye taşı…')
			.setIcon('folder-kanban')
			.onClick(() => {
				new ProjectPickerModal(plugin.app, plugin, (proj) => {
					if (!proj) return;
					const pf = plugin.app.vault.getAbstractFileByPath(proj.path);
					if (!(pf instanceof TFile) || !pf.parent) return;
					void plugin.actions
						.moveAttachmentToFolder(f, pf.parent.path)
						.then(() => new Notice(`Projeye taşındı: ${proj.basename}`));
				}).open();
			}),
	);

	menu.addSeparator();

	menu.addItem((i) =>
		i
			.setTitle('Arşivle')
			.setIcon('archive')
			.onClick(() => {
				void plugin.actions
					.moveAttachmentToFolder(f, rootFolderFor('archive', folders))
					.then(() => new Notice(`Arşive taşındı: ${att.name}`));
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

/** Maps an attachment path to its existing `para: resource` companion note path, if any. */
function computeCompanionNoteMap(
	app: App,
	resourceNotes: readonly ContainerItem[],
	resourceFiles: readonly AttachmentItem[],
): Map<string, string> {
	const out = new Map<string, string>();
	const resolved = app.metadataCache.resolvedLinks ?? {};
	const byLowerTitle = new Map<string, string>();
	for (const note of resourceNotes) {
		byLowerTitle.set(note.basename.toLowerCase(), note.path);
		const links = resolved[note.path];
		if (links) {
			for (const targetPath of Object.keys(links)) {
				if (!out.has(targetPath)) out.set(targetPath, note.path);
			}
		}
	}
	for (const f of resourceFiles) {
		if (out.has(f.path)) continue;
		const expected = `${f.basename} - notlar`.toLowerCase();
		const match = byLowerTitle.get(expected);
		if (match) out.set(f.path, match);
	}
	return out;
}

async function fillResourceExcerpt(
	app: App,
	path: string,
	target: HTMLElement,
	maxChars = 130,
): Promise<void> {
	const file = app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile)) {
		target.remove();
		return;
	}
	try {
		const content = await app.vault.cachedRead(file);
		if (!target.isConnected) return;
		const excerpt = extractExcerpt(content, maxChars);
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

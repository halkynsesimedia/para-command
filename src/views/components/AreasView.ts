import { Menu, Notice, setIcon, TFile } from 'obsidian';
import { dateBoundsForRange } from '../../data/focusMap';
import { projectFolderOf } from '../../data/paths';
import {
	activeProjects,
	areas,
	attachmentsInArea,
	implicitAreaNames,
	openTasksOf,
	projectProgress,
	projectsInArea,
	resourcesInArea,
	spentInProjects,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { ContainerItem } from '../../types';
import { NewProjectModal } from '../../ui/NewProjectModal';
import { todayISO } from '../../utils/dates';
import { formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers, openVaultFile } from '../../utils/openFile';
import {
	renderAreaWidgetStrip,
	type AreaFilterMode,
	type AreaSummaryMetric,
} from './areaWidgets';
import { renderEmptyState, renderHero } from './hero';
import { renderKpiStrip } from './kpiStrip';
import { renderSearchBox } from './ParaListView';

export interface AreasViewState {
	query: string;
	filter: AreaFilterMode;
}

interface EnrichedArea {
	key: string;
	name: string;
	note?: ContainerItem;
	isImplicit: boolean;
	standard?: string;
	activeProjects: ContainerItem[];
	waitingProjects: ContainerItem[];
	allOpenProjects: ContainerItem[];
	openTasks: number;
	doneTasks: number;
	totalTasks: number;
	ratio: number;
	weekSpent: number;
	resourceCount: number;
	fileCount: number;
}

/**
 * Upgraded `AREAS.` command screen matching `BUGÜN.`, `PROJECTS.`, and `RESOURCES.`:
 * - 4 live Canvas 2D Dot-Matrix telemetry widgets (Denge, Odak payı, Proje yükü, Standartlar)
 * - Dual-field quick create bar (Area name + ongoing `standard:` in one step)
 * - Filter pills (`Tümü`, `Canlı`, `İhmal edilen`, `Örtük`) + 1-click bulk formalize + live search
 * - 2-column Split Dot-Matrix Area Vitality Cards (`para-score-card`) with 10×6 dot-matrix,
 *   4 tinted metric rows, active project pills, `+ Proje` quick launch, and right-click menu.
 */
export function renderAreasView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	state: AreasViewState,
	onStateChange: (patch: Partial<AreasViewState>) => void,
	onQueryOnly: (q: string) => void,
): void {
	const today = todayISO();
	const weekBounds = dateBoundsForRange('week', today);
	const areaNotes = areas(snap);
	const implicitNames = implicitAreaNames(snap);
	const allActiveProjs = activeProjects(snap);
	const unassignedActive = allActiveProjs.filter((p) => !p.areaLink?.trim()).length;

	const enriched: EnrichedArea[] = [];

	const buildEntry = (name: string, note?: ContainerItem): EnrichedArea => {
		const ref = { path: note?.path, name };
		const linkedOpen = projectsInArea(snap, ref, false);
		const act = linkedOpen.filter((p) => p.status === 'active');
		const wait = linkedOpen.filter((p) => p.status === 'waiting');
		const res = resourcesInArea(snap, ref);
		const folders = linkedOpen
			.map((p) => projectFolderOf(p))
			.filter((f): f is string => Boolean(f));
		const files = attachmentsInArea(snap, name, folders);

		let doneTasks = 0;
		let totalTasks = 0;
		let openTasks = 0;
		for (const p of linkedOpen) {
			const prog = projectProgress(snap, p.path);
			doneTasks += prog.done;
			totalTasks += prog.total;
			openTasks += openTasksOf(snap, p.path).length;
		}
		const ratio =
			totalTasks > 0
				? doneTasks / totalTasks
				: act.length > 0
					? 0.25
					: 0;
		const weekSpent = spentInProjects(
			snap,
			linkedOpen.map((p) => p.path),
			weekBounds,
		);

		return {
			key: note ? note.path : `implicit:${name}`,
			name,
			note,
			isImplicit: !note,
			standard: note?.standard,
			activeProjects: act,
			waitingProjects: wait,
			allOpenProjects: linkedOpen,
			openTasks,
			doneTasks,
			totalTasks,
			ratio,
			weekSpent,
			resourceCount: res.length,
			fileCount: files.length,
		};
	};

	for (const a of areaNotes) {
		enriched.push(buildEntry(a.basename, a));
	}
	for (const name of implicitNames) {
		enriched.push(buildEntry(name));
	}

	const liveCount = enriched.filter((e) => e.activeProjects.length > 0).length;
	const neglectedCount = enriched.filter(
		(e) => !e.isImplicit && e.activeProjects.length === 0,
	).length;
	const implicitCount = implicitNames.length;

	renderHero(parent, {
		heading: 'AREAS',
		subtitle: `${areaNotes.length} sorumluluk alanı · ${liveCount} canlı · ${neglectedCount} ihmal edilen${implicitCount > 0 ? ` · ${implicitCount} örtük` : ''}`,
	});

	// Bento 4-card KPI strip for Areas
	const totalAreaWeekSpent = enriched.reduce((sum, e) => sum + e.weekSpent, 0);
	renderKpiStrip(parent, 'Alanlar özet metrikleri', [
		{
			featured: true,
			icon: 'layers',
			label: 'Canlı alanlar',
			badge: `${areaNotes.length} tanımlı`,
			badgeTone: liveCount > 0 ? 'ok' : 'neutral',
			value: String(liveCount),
			detail: 'aktif projesi olan',
			ratio: enriched.length > 0 ? liveCount / enriched.length : 0,
			onClick: () => onStateChange({ filter: state.filter === 'active' ? 'all' : 'active' }),
		},
		{
			icon: 'alert-triangle',
			label: 'İhmal edilen',
			badge: neglectedCount > 0 ? 'Gözden geçir' : 'Dengede',
			badgeTone: neglectedCount > 0 ? 'warn' : 'ok',
			value: String(neglectedCount),
			detail: 'aktif projesi yok',
			ratio: areaNotes.length > 0 ? neglectedCount / areaNotes.length : 0,
			onClick: () => onStateChange({ filter: state.filter === 'neglected' ? 'all' : 'neglected' }),
		},
		{
			icon: 'link-2',
			label: 'Örtük / sahipsiz',
			badge: unassignedActive > 0 ? `${unassignedActive} proje alansız` : 'Bağlı',
			badgeTone: implicitCount > 0 || unassignedActive > 0 ? 'warn' : 'ok',
			value: String(implicitCount),
			detail: 'resmileşmemiş alan',
			ratio: enriched.length > 0 ? implicitCount / enriched.length : 0,
			onClick: () => onStateChange({ filter: state.filter === 'implicit' ? 'all' : 'implicit' }),
		},
		{
			icon: 'timer',
			label: 'Haftalık odak',
			badge: 'Bu hafta',
			badgeTone: totalAreaWeekSpent > 0 ? 'ok' : 'neutral',
			value: formatMinutes(totalAreaWeekSpent),
			detail: 'alanlara dağıtılan',
			ratio: Math.min(1, totalAreaWeekSpent / 600),
		},
	]);

	if (plugin.settings.showDotWidgets) {
		const widgetMetrics: AreaSummaryMetric[] = enriched.map((e) => ({
			key: e.key,
			name: e.name,
			isImplicit: e.isImplicit,
			hasStandard: Boolean(e.standard?.trim()),
			activeProjectCount: e.activeProjects.length,
			waitingProjectCount: e.waitingProjects.length,
			openTaskCount: e.openTasks,
			doneTaskCount: e.doneTasks,
			totalTaskCount: e.totalTasks,
			weekSpent: e.weekSpent,
			assetCount: e.resourceCount + e.fileCount,
		}));
		renderAreaWidgetStrip(
			parent,
			widgetMetrics,
			unassignedActive,
			state.filter,
			{
				onCycleFilter: () => {
					const modes: AreaFilterMode[] =
						implicitCount > 0
							? ['all', 'active', 'neglected', 'implicit']
							: ['all', 'active', 'neglected'];
					const next = modes[(modes.indexOf(state.filter) + 1) % modes.length]!;
					onStateChange({ filter: next });
				},
				onOpenArea: (areaKey) => plugin.openAreaDetail(areaKey),
			},
		);
	}

	// Dual-input Quick Create Bar (Area Name + Standard to Maintain)
	renderCreateAreaBar(parent, plugin);

	if (enriched.length === 0) {
		renderEmptyState(parent, {
			title: 'Henüz sorumluluk alanı tanımlı değil',
			description:
				'Sürekli belirli bir standartta tutman gereken yaşam ve iş alanlarını (Sağlık, Finans, Ürün, Ekip vb.) yukarıdan standartlarıyla birlikte ekleyebilirsin.',
		});
		return;
	}

	// Filter Pills + Bulk Formalize Toolbar
	const toolbar = parent.createDiv({ cls: 'para-resource-toolbar' });
	const pills = toolbar.createDiv({ cls: 'para-preset-bar' });
	const filterDefs: Array<{ id: AreaFilterMode; label: string; count: number }> = [
		{ id: 'all', label: 'Tümü', count: enriched.length },
		{ id: 'active', label: 'Canlı', count: liveCount },
		{ id: 'neglected', label: 'İhmal edilen', count: neglectedCount },
	];
	if (implicitCount > 0 || state.filter === 'implicit') {
		filterDefs.push({ id: 'implicit', label: 'Örtük', count: implicitCount });
	}
	for (const def of filterDefs) {
		const b = pills.createEl('button', {
			cls:
				state.filter === def.id
					? 'para-preset-pill para-preset-pill-active'
					: 'para-preset-pill',
			text: `${def.label} (${def.count})`,
			attr: { type: 'button' },
		});
		b.addEventListener('click', () => onStateChange({ filter: def.id }));
	}

	if (implicitCount > 0) {
		const rightControls = toolbar.createDiv({ cls: 'para-resource-controls' });
		const formalizeAllBtn = rightControls.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			attr: {
				type: 'button',
				title: 'Tüm örtük alanlar için resmi alan notlarını oluştur',
			},
		});
		const fIcon = formalizeAllBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(fIcon, 'sparkles');
		formalizeAllBtn.createSpan({
			text: `${implicitCount} örtük alanı resmileştir`,
		});
		formalizeAllBtn.addEventListener('click', () => {
			formalizeAllBtn.disabled = true;
			void (async () => {
				for (const name of implicitNames) {
					await plugin.actions.createContainer('area', name);
				}
				new Notice(`${implicitNames.length} alan notu oluşturuldu.`);
			})();
		});
	}

	let resultsWrap!: HTMLDivElement;

	const renderResults = (rawQuery: string): void => {
		resultsWrap.empty();
		const q = rawQuery.trim().toLowerCase();

		const filtered = enriched.filter((e) => {
			if (state.filter === 'active' && e.activeProjects.length === 0) return false;
			if (
				state.filter === 'neglected' &&
				(e.isImplicit || e.activeProjects.length > 0)
			) {
				return false;
			}
			if (state.filter === 'implicit' && !e.isImplicit) return false;
			if (!q) return true;
			if (e.name.toLowerCase().includes(q)) return true;
			if ((e.standard ?? '').toLowerCase().includes(q)) return true;
			return e.allOpenProjects.some((p) => p.basename.toLowerCase().includes(q));
		});

		if (filtered.length === 0) {
			renderEmptyState(resultsWrap, {
				title: 'Filtreye uyan alan yok',
				description:
					'Arama metnini veya durum filtresini temizleyerek diğer sorumluluk alanlarını görüntüleyebilirsin.',
			});
			return;
		}

		const grid = resultsWrap.createDiv({ cls: 'para-project-grid' });
		for (const item of filtered) {
			renderAreaVitalityCard(grid, plugin, snap, item);
		}
	};

	renderSearchBox(parent, {
		value: state.query,
		placeholder: 'Alan, korunan standart veya bağlı proje ara…',
		ariaLabel: 'Alan ara',
		onInput: (next) => {
			onQueryOnly(next);
			renderResults(next);
		},
	});

	resultsWrap = parent.createDiv();
	renderResults(state.query);
}

// ---------------------------------------------------------------------------
// Dual-Input Quick Create Bar (Area Name + Ongoing Standard)

function renderCreateAreaBar(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
): void {
	const bar = parent.createDiv({ cls: 'para-add-task-bar para-area-create-bar' });
	const icon = bar.createSpan({
		cls: 'para-capture-icon',
		attr: { 'aria-hidden': 'true' },
	});
	setIcon(icon, 'layers');

	const nameInput = bar.createEl('input', {
		cls: 'para-capture-input para-area-create-name',
		attr: {
			type: 'text',
			placeholder: 'Yeni sorumluluk alanı ekle (örneğin sağlık, finans, ürün)…',
			'aria-label': 'Yeni alan adı',
		},
	});

	const stdInput = bar.createEl('input', {
		cls: 'para-capture-input para-area-create-std',
		attr: {
			type: 'text',
			placeholder: 'Korunacak standart (isteğe bağlı, örneğin haftada 3 antrenman)…',
			'aria-label': 'Korunacak standart',
		},
	});

	const addBtn = bar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-crimson para-capture-btn',
		attr: { type: 'button' },
	});
	const bIcon = addBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(bIcon, 'plus');
	addBtn.createSpan({ text: 'Alan ekle' });

	const submit = async (): Promise<void> => {
		const name = nameInput.value.trim();
		if (!name) {
			nameInput.focus();
			return;
		}
		const standard = stdInput.value.trim();
		addBtn.disabled = true;
		nameInput.disabled = true;
		stdInput.disabled = true;
		try {
			const file = await plugin.actions.createContainer('area', name);
			if (standard) {
				await plugin.actions.patch(file, { standard });
			}
			nameInput.value = '';
			stdInput.value = '';
			new Notice(`Alan oluşturuldu: ${name}`);
			plugin.openAreaDetail(file.path);
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Alan oluşturulamadı: ${msg}`);
		} finally {
			addBtn.disabled = false;
			nameInput.disabled = false;
			stdInput.disabled = false;
		}
	};

	addBtn.addEventListener('click', () => void submit());
	const onKey = (evt: KeyboardEvent): void => {
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void submit();
		}
	};
	nameInput.addEventListener('keydown', onKey);
	stdInput.addEventListener('keydown', onKey);
}

// ---------------------------------------------------------------------------
// Split Dot-Matrix Area Vitality Card

function renderAreaVitalityCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	area: EnrichedArea,
): void {
	const hasActive = area.activeProjects.length > 0;
	const hasWaiting = !hasActive && area.waitingProjects.length > 0;
	const isNeglected = !area.isImplicit && !hasActive && !hasWaiting;

	const pct =
		area.totalTasks > 0
			? Math.round(area.ratio * 100)
			: hasActive
				? 25
				: 0;

	const tone = area.isImplicit
		? 'gold'
		: hasActive && pct >= 60
			? 'ok'
			: hasActive
				? 'gold'
				: hasWaiting
					? 'muted'
					: 'accent';

	const cardCls = [
		'para-project-card',
		'para-score-card',
		'para-area-score-card',
		isNeglected ? 'para-area-card-neglected' : '',
	]
		.filter(Boolean)
		.join(' ');
	const card = parent.createDiv({ cls: cardCls });

	card.addEventListener('contextmenu', (evt) => {
		showAreaCardMenu(evt, plugin, area);
	});

	// Header: Title + Status badge
	const head = card.createDiv({ cls: 'para-score-head' });
	const titleBtn = head.createEl('button', {
		cls: 'para-project-card-title',
		text: area.name,
		attr: {
			type: 'button',
			title: area.note
				? 'Alan komuta sayfası (Ctrl+Tık: notu aç)'
				: 'Örtük alan komuta sayfası',
		},
	});
	titleBtn.addEventListener('click', (evt) => {
		if ((evt.metaKey || evt.ctrlKey) && area.note) {
			void openVaultFile(plugin.app, area.note.path, evt);
			return;
		}
		plugin.openAreaDetail(area.key);
	});

	const statusChipCls = area.isImplicit
		? 'para-chip para-chip-warn'
		: hasActive
			? 'para-chip para-chip-ok'
			: hasWaiting
				? 'para-chip para-chip-muted'
				: 'para-chip para-chip-warn';
	const statusChipText = area.isImplicit
		? 'Örtük alan'
		: hasActive
			? 'Canlı'
			: hasWaiting
				? 'Beklemede'
				: 'İhmal edildi';
	head.createSpan({ cls: statusChipCls, text: statusChipText });

	// Standard line (Tiago Forte's defining characteristic of an Area)
	const stdLine = card.createDiv({
		cls: area.standard
			? 'para-area-standard-line'
			: 'para-area-standard-line para-area-standard-empty',
	});
	const stdIcon = stdLine.createSpan({
		cls: 'para-area-std-icon',
		attr: { 'aria-hidden': 'true' },
	});
	setIcon(stdIcon, area.standard ? 'shield-check' : 'compass');
	stdLine.createSpan({
		text: area.standard
			? area.standard
			: area.isImplicit
				? 'Henüz resmi alan notu oluşturulmadı'
				: 'Korunacak standart tanımlanmadı',
	});

	// Split Body: Left 10x6 Dot-Matrix + Right 4 Metric Rows
	const split = card.createDiv({ cls: 'para-score-split' });

	const left = split.createDiv({ cls: 'para-score-left' });
	left.createDiv({
		cls: 'para-score-eyebrow',
		text: area.totalTasks > 0 ? 'GÖREV İLERLEME' : 'CANLILIK',
	});
	const valRow = left.createDiv({ cls: 'para-score-num-row' });
	valRow.createSpan({ cls: 'para-score-num', text: String(pct) });
	valRow.createSpan({ cls: 'para-score-pct', text: '%' });

	const DOT_COLS = 10;
	const DOT_ROWS = 6;
	const TOTAL_DOTS = DOT_COLS * DOT_ROWS;
	const litCount = Math.round((pct / 100) * TOTAL_DOTS);

	const matrix = left.createDiv({
		cls: `para-score-matrix para-score-tone-${tone}`,
		attr: {
			role: 'img',
			'aria-label': `${area.name} canlılık %${pct}`,
		},
	});
	for (let r = 0; r < DOT_ROWS; r++) {
		const rowFromBottom = DOT_ROWS - 1 - r;
		for (let c = 0; c < DOT_COLS; c++) {
			const idx = rowFromBottom * DOT_COLS + c;
			matrix.createSpan({
				cls: idx < litCount ? 'para-score-dot para-score-dot-on' : 'para-score-dot',
			});
		}
	}

	const right = split.createDiv({ cls: 'para-score-rows' });
	addAreaScoreRow(
		right,
		'folder-kanban',
		hasActive ? 'amber' : 'crimson',
		'PROJELER',
		area.waitingProjects.length > 0
			? `${area.activeProjects.length} aktif · ${area.waitingProjects.length} bek.`
			: `${area.activeProjects.length} aktif`,
	);
	addAreaScoreRow(
		right,
		'check-square',
		'sky',
		'AÇIK GÖREV',
		area.totalTasks > 0
			? `${area.openTasks} açık (${area.doneTasks}/${area.totalTasks})`
			: '0 açık',
	);
	addAreaScoreRow(
		right,
		'timer',
		'emerald',
		'BU HAFTA',
		area.weekSpent > 0 ? formatMinutes(area.weekSpent) : '0 dk',
	);
	const totalVaultAssets = area.resourceCount + area.fileCount;
	addAreaScoreRow(
		right,
		'book-open',
		'violet',
		'BİRİKİM',
		area.fileCount > 0
			? `${area.resourceCount} not · ${area.fileCount} dosya`
			: `${totalVaultAssets} kaynak`,
	);

	// Linked active/waiting project chips shelf
	const projShelf = card.createDiv({ cls: 'para-project-next para-score-next' });
	if (area.allOpenProjects.length > 0) {
		const pills = projShelf.createDiv({ cls: 'para-area-card-pills' });
		for (const p of area.allOpenProjects.slice(0, 4)) {
			const pOpen = openTasksOf(snap, p.path).length;
			const pill = pills.createEl('button', {
				cls:
					p.status === 'waiting'
						? 'para-chip para-chip-btn para-chip-muted'
						: 'para-chip para-chip-btn',
				text: `${p.basename} (${pOpen})`,
				attr: { type: 'button', title: `${p.basename} proje detayını aç` },
			});
			pill.addEventListener('click', () => plugin.openProjectDetail(p.path));
		}
		if (area.allOpenProjects.length > 4) {
			pills.createSpan({
				cls: 'para-meta-text',
				text: `+${area.allOpenProjects.length - 4}`,
			});
		}
	} else {
		projShelf.createSpan({
			cls: 'para-project-next-empty',
			text: 'Bu alanı ileri taşıyan aktif bir proje yok.',
		});
	}

	// Footer actions
	const actions = card.createDiv({ cls: 'para-inbox-actions para-card-actions-split' });
	const leftActions = actions.createDiv({ cls: 'para-inbox-actions' });
	const rightActions = actions.createDiv({ cls: 'para-inbox-actions para-action-end' });

	const detailBtn = leftActions.createEl('button', {
		cls: 'para-btn para-btn-sm',
		text: 'Alanı aç',
		attr: { type: 'button' },
	});
	detailBtn.addEventListener('click', () => plugin.openAreaDetail(area.key));

	const newProjBtn = leftActions.createEl('button', {
		cls: isNeglected ? 'para-btn para-btn-sm para-btn-primary' : 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button', title: `${area.name} alanında yeni proje başlat` },
	});
	const pIcon = newProjBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(pIcon, 'plus');
	newProjBtn.createSpan({ text: 'Proje' });
	newProjBtn.addEventListener('click', () => {
		new NewProjectModal(plugin.app, plugin, {
			initialArea: area.name,
			onCreated: (file) => plugin.openProjectDetail(file.path),
		}).open();
	});

	if (area.note) {
		const noteBtn = leftActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Not',
			attr: { type: 'button' },
		});
		bindOpenFileHandlers(noteBtn, plugin.app, area.note.path);
	} else {
		const formalizeBtn = leftActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Resmileştir',
			attr: { type: 'button', title: '2 Areas/ altında resmi alan notunu oluştur' },
		});
		formalizeBtn.addEventListener('click', () => {
			formalizeBtn.disabled = true;
			void plugin.actions.createContainer('area', area.name).then((file) => {
				new Notice(`Alan notu oluşturuldu: ${area.name}`);
				plugin.openAreaDetail(file.path);
			});
		});
	}

	const moreBtn = rightActions.createEl('button', {
		cls: 'para-icon-btn',
		attr: { type: 'button', 'aria-label': 'Alan menüsü', title: 'Daha fazla işlem' },
	});
	setIcon(moreBtn, 'more-horizontal');
	moreBtn.addEventListener('click', (evt) => {
		showAreaCardMenu(evt, plugin, area);
	});
}

function addAreaScoreRow(
	parent: HTMLElement,
	iconName: string,
	tint: 'amber' | 'emerald' | 'violet' | 'sky' | 'crimson',
	label: string,
	value: string,
): void {
	const row = parent.createDiv({ cls: 'para-score-row' });
	const badge = row.createSpan({ cls: `para-score-icon para-score-icon-${tint}` });
	setIcon(badge, iconName);
	row.createSpan({ cls: 'para-score-row-label', text: label });
	row.createSpan({ cls: 'para-score-row-val', text: value });
}

function showAreaCardMenu(
	evt: MouseEvent,
	plugin: ParaCommandPlugin,
	area: EnrichedArea,
): void {
	evt.preventDefault();
	evt.stopPropagation();

	const menu = new Menu();

	menu.addItem((item) =>
		item
			.setTitle('Alan komuta sayfasını aç')
			.setIcon('layers')
			.onClick(() => plugin.openAreaDetail(area.key)),
	);

	if (area.note) {
		const notePath = area.note.path;
		menu.addItem((item) =>
			item
				.setTitle('Notu yeni sekmede aç')
				.setIcon('file-text')
				.onClick(() => void openVaultFile(plugin.app, notePath, undefined, 'tab')),
		);
		menu.addItem((item) =>
			item
				.setTitle('Notu yan bölmede aç')
				.setIcon('columns-2')
				.onClick(() => void openVaultFile(plugin.app, notePath, undefined, 'split')),
		);
	} else {
		menu.addItem((item) =>
			item
				.setTitle('Resmi alan notu oluştur')
				.setIcon('sparkles')
				.onClick(() => {
					void plugin.actions.createContainer('area', area.name).then((file) => {
						new Notice(`Alan notu oluşturuldu: ${area.name}`);
						plugin.openAreaDetail(file.path);
					});
				}),
		);
	}

	menu.addSeparator();

	menu.addItem((item) =>
		item
			.setTitle('Bu alanda yeni proje başlat')
			.setIcon('folder-plus')
			.onClick(() => {
				new NewProjectModal(plugin.app, plugin, {
					initialArea: area.name,
					onCreated: (file) => plugin.openProjectDetail(file.path),
				}).open();
			}),
	);

	if (area.note) {
		const notePath = area.note.path;
		menu.addSeparator();
		menu.addItem((item) =>
			item
				.setTitle('Alanı arşivle')
				.setIcon('archive')
				.onClick(() => {
					const f = plugin.app.vault.getAbstractFileByPath(notePath);
					if (!(f instanceof TFile)) return;
					void plugin.actions.setPara(f, 'archive').then(() => {
						new Notice(`Alan arşivlendi: ${area.name}`);
					});
				}),
		);
	}

	menu.showAtMouseEvent(evt);
}

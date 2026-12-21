import { App, Notice, setIcon, TFile } from 'obsidian';
import { dateBoundsForRange } from '../../data/focusMap';
import { projectFolderOf } from '../../data/paths';
import {
	compareByDistill,
	DISTILL_LABELS,
	nextDistillStage,
} from '../../data/resurface';
import {
	attachmentsInArea,
	nextTask,
	openTaskCountInProjects,
	openTasksOf,
	projectProgress,
	projects,
	projectsInArea,
	resourcesInArea,
	spentInProjects,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import type { ContainerItem } from '../../types';
import { NewProjectModal } from '../../ui/NewProjectModal';
import { todayISO } from '../../utils/dates';
import { extractExcerpt } from '../../utils/excerpt';
import { formatDueBadge, formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers, openVaultFile } from '../../utils/openFile';
import { renderAttachmentRow } from './attachmentRow';
import { renderEmptyState } from './hero';

/**
 * Command cockpit for a single Area (`para: area` note or implicit area
 * referenced by projects). Mirrors `ProjectDetailView` so Projects and Areas
 * share a consistent command-center interaction model (U1):
 * - Title click -> Area cockpit
 * - `Notu aç` / `Yana aç` -> raw markdown note
 */
export function renderAreaDetailView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	areaKey: string,
): void {
	const today = todayISO();
	const isImplicit = areaKey.startsWith('implicit:');
	const raw = isImplicit ? undefined : snap.byPath.get(areaKey);
	const areaNote = raw?.kind === 'container' && raw.para === 'area' ? raw : undefined;
	const areaName = isImplicit
		? areaKey.slice('implicit:'.length)
		: areaNote?.basename;

	if (!areaName) {
		const back = parent.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			attr: { type: 'button' },
		});
		const icon = back.createSpan({ cls: 'para-btn-icon' });
		setIcon(icon, 'arrow-left');
		back.createSpan({ text: 'Alanlara dön' });
		back.addEventListener('click', () => plugin.openAreaDetail(null));
		renderEmptyState(parent, {
			title: 'Alan bulunamadı',
			description: 'Bu sorumluluk alanı taşınmış, silinmiş veya yeniden adlandırılmış olabilir.',
		});
		return;
	}

	const areaRef = { path: areaNote?.path, name: areaName };
	const linkedAllProjects = projectsInArea(snap, areaRef, true);
	const activeLinked = linkedAllProjects.filter((p) => p.para === 'project' && p.status === 'active');
	const waitingLinked = linkedAllProjects.filter((p) => p.para === 'project' && p.status === 'waiting');
	const archivedLinked = linkedAllProjects.filter(
		(p) => p.para === 'archive' || p.status === 'done' || p.status === 'dropped',
	);
	const linkedResources = resourcesInArea(snap, areaRef).sort(compareByDistill);
	const weekBounds = dateBoundsForRange('week', today);
	const weekSpent = spentInProjects(
		snap,
		linkedAllProjects.map((p) => p.path),
		weekBounds,
	);
	const openTaskCount = openTaskCountInProjects(
		snap,
		[...activeLinked, ...waitingLinked].map((p) => p.path),
	);

	// Top bar
	const topBar = parent.createDiv({ cls: 'para-detail-topbar' });
	const backBtn = topBar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button' },
	});
	const backIcon = backBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(backIcon, 'arrow-left');
	backBtn.createSpan({ text: 'Areas' });
	backBtn.addEventListener('click', () => plugin.openAreaDetail(null));

	const topActions = topBar.createDiv({ cls: 'para-inbox-actions' });
	if (areaNote) {
		const openBtn = topActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			attr: { type: 'button' },
		});
		const oIcon = openBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(oIcon, 'file-text');
		openBtn.createSpan({ text: 'Notu aç' });
		openBtn.addEventListener('click', (evt) => {
			void openVaultFile(plugin.app, areaNote.path, evt, 'tab');
		});

		const splitBtn = topActions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			attr: { type: 'button', title: 'Yan bölmede aç' },
		});
		const sIcon = splitBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(sIcon, 'columns-2');
		splitBtn.createSpan({ text: 'Yana aç' });
		splitBtn.addEventListener('click', (evt) => {
			void openVaultFile(plugin.app, areaNote.path, evt, 'split');
		});
	} else {
		const promoteBtn = topActions.createEl('button', {
			cls: 'para-btn para-btn-sm',
			attr: { type: 'button' },
		});
		const pIcon = promoteBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(pIcon, 'file-plus');
		promoteBtn.createSpan({ text: 'Alan notu oluştur' });
		promoteBtn.addEventListener('click', () => {
			promoteBtn.disabled = true;
			void plugin.actions.createContainer('area', areaName).then((file) => {
				new Notice(`Alan notu oluşturuldu: ${areaName}`);
				plugin.openAreaDetail(file.path);
			});
		});
	}

	const newProjBtn = topActions.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-primary',
		attr: { type: 'button' },
	});
	const npIcon = newProjBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(npIcon, 'folder-plus');
	newProjBtn.createSpan({ text: 'Bu alanda proje' });
	newProjBtn.addEventListener('click', () => {
		new NewProjectModal(plugin.app, plugin, {
			initialArea: areaName,
			onCreated: (file) => plugin.openProjectDetail(file.path),
		}).open();
	});

	// Title & status chips
	const header = parent.createDiv({ cls: 'para-detail-header' });
	header.createDiv({ cls: 'para-hero-eyebrow', text: 'SORUMLULUK ALANI' });
	const title = header.createEl('h1', {
		cls: 'para-title para-title-detail',
		text: areaName,
	});
	title.createSpan({ cls: 'para-square-dot', attr: { 'aria-hidden': 'true' } });

	const meta = header.createDiv({ cls: 'para-inbox-meta' });
	meta.createSpan({
		cls: areaNote ? 'para-chip para-chip-ok' : 'para-chip para-chip-warn',
		text: areaNote ? 'Alan notu aktif' : 'Örtük alan (notu yok)',
	});
	if (activeLinked.length === 0) {
		meta.createSpan({ cls: 'para-chip para-chip-muted', text: 'Aktif proje yok' });
	}
	if (weekSpent > 0) {
		meta.createSpan({
			cls: 'para-chip',
			text: `Bu hafta ${formatMinutes(weekSpent)}`,
		});
	}

	// Ongoing standard card (inline editable for real area notes)
	if (areaNote) {
		renderStandardCard(parent, plugin, areaNote);
		const excerptCard = parent.createDiv({ cls: 'para-excerpt-panel' });
		void fillNoteExcerpt(plugin.app, areaNote.path, excerptCard);
	}

	// Summary metrics strip
	const statsCard = parent.createDiv({ cls: 'para-card para-detail-stats' });
	const metrics = statsCard.createDiv({ cls: 'para-detail-metrics' });
	addMetric(metrics, 'Aktif proje', String(activeLinked.length));
	addMetric(metrics, 'Açık görev', String(openTaskCount));
	addMetric(metrics, 'Bu hafta odak', formatMinutes(weekSpent));
	addMetric(metrics, 'Kaynak', String(linkedResources.length));

	// Active & waiting projects
	const projGroup = parent.createDiv({ cls: 'para-group' });
	const projHead = projGroup.createDiv({ cls: 'para-group-head para-group-head-split' });
	const projHeadLeft = projHead.createDiv({ cls: 'para-group-head-left' });
	projHeadLeft.createSpan({ cls: 'para-label', text: 'Bağlı projeler' });
	projHeadLeft.createSpan({
		cls: 'para-badge',
		text: String(activeLinked.length + waitingLinked.length),
	});

	// Inline quick-link dropdown for unassigned projects
	const otherProjects = projects(snap).filter(
		(p) =>
			(p.status === 'active' || p.status === 'waiting') &&
			!linkedAllProjects.some((lp) => lp.path === p.path),
	);
	if (otherProjects.length > 0) {
		const linkWrap = projHead.createDiv({ cls: 'para-inline-picker' });
		const select = linkWrap.createEl('select', {
			cls: 'para-select-mini',
			attr: { 'aria-label': 'Mevcut proje bağla' },
		});
		select.createEl('option', { value: '', text: 'Mevcut proje bağla…' });
		for (const op of otherProjects) {
			select.createEl('option', {
				value: op.path,
				text: op.areaLink ? `${op.basename} (${op.areaLink})` : op.basename,
			});
		}
		select.addEventListener('change', () => {
			const targetPath = select.value;
			if (!targetPath) return;
			const file = plugin.app.vault.getAbstractFileByPath(targetPath);
			if (file instanceof TFile) {
				void plugin.actions.setContainerArea(file, areaName).then(() => {
					new Notice(`"${file.basename}" → ${areaName} alanına bağlandı.`);
				});
			}
		});
	}

	if (activeLinked.length === 0 && waitingLinked.length === 0) {
		renderEmptyState(projGroup, {
			title: 'Bu alanda aktif proje yok',
			description:
				'Bu sorumluluk alanındaki standardı iyileştirmek veya korumak için bir proje başlatabilir ya da mevcut bir projeyi bağlayabilirsin.',
			actionLabel: 'Yeni proje başlat',
			onAction: () => {
				new NewProjectModal(plugin.app, plugin, {
					initialArea: areaName,
					onCreated: (file) => plugin.openProjectDetail(file.path),
				}).open();
			},
		});
	} else {
		const grid = projGroup.createDiv({ cls: 'para-project-grid' });
		for (const p of [...activeLinked, ...waitingLinked]) {
			renderCompactProjectCard(grid, plugin, snap, p, today);
		}
	}

	// Linked resources + quick add resource bar
	const resGroup = parent.createDiv({ cls: 'para-group' });
	const resHead = resGroup.createDiv({ cls: 'para-group-head' });
	resHead.createSpan({ cls: 'para-label', text: 'Bağlı kaynaklar' });
	resHead.createSpan({ cls: 'para-badge', text: String(linkedResources.length) });

	const resBar = resGroup.createDiv({ cls: 'para-capture-bar para-capture-bar-compact' });
	const resLead = resBar.createSpan({ cls: 'para-capture-icon', attr: { 'aria-hidden': 'true' } });
	setIcon(resLead, 'book-open');
	const resInput = resBar.createEl('input', {
		cls: 'para-capture-input',
		attr: {
			type: 'text',
			placeholder: `"${areaName}" alanına yeni kaynak notu ekle…`,
			'aria-label': 'Yeni kaynak notu',
		},
	});
	const resBtn = resBar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-primary para-capture-btn',
		attr: { type: 'button' },
	});
	const rbIcon = resBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(rbIcon, 'plus');
	resBtn.createSpan({ text: 'Kaynak ekle' });

	const submitResource = async (): Promise<void> => {
		const value = resInput.value.trim();
		if (!value) {
			resInput.focus();
			return;
		}
		resBtn.disabled = true;
		resInput.disabled = true;
		try {
			await plugin.actions.createContainer('resource', value, areaName);
			resInput.value = '';
			new Notice(`Kaynak eklendi → ${areaName}`);
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Kaynak oluşturulamadı: ${msg}`);
		} finally {
			resBtn.disabled = false;
			resInput.disabled = false;
			resInput.focus();
		}
	};
	resBtn.addEventListener('click', () => void submitResource());
	resInput.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void submitResource();
		}
	});

	if (linkedResources.length === 0) {
		resGroup.createDiv({
			cls: 'para-flat-empty',
			text: 'Henüz bu alana bağlı kaynak notu yok.',
		});
	} else {
		const list = resGroup.createDiv({ cls: 'para-agenda-list' });
		for (const res of linkedResources) {
			const row = list.createDiv({ cls: 'para-para-row' });
			const main = row.createDiv({ cls: 'para-para-main' });
			const titleLine = main.createDiv({ cls: 'para-inbox-meta' });
			const titleBtn = titleLine.createEl('button', {
				cls: 'para-agenda-title',
				text: res.basename,
				attr: { type: 'button', title: res.path },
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
				const f = plugin.app.vault.getAbstractFileByPath(res.path);
				if (!(f instanceof TFile)) return;
				void plugin.actions.setResourceDistill(f, nextDistillStage(stage));
			});
			if (res.created) main.createDiv({ cls: 'para-agenda-sub', text: res.created });

			const actions = row.createDiv({ cls: 'para-inbox-actions' });
			const projBtn = actions.createEl('button', {
				cls: 'para-btn para-btn-sm',
				text: 'Proje yap',
				attr: { type: 'button' },
			});
			projBtn.addEventListener('click', () => {
				const f = plugin.app.vault.getAbstractFileByPath(res.path);
				if (!(f instanceof TFile)) return;
				void plugin.actions.convertToProject(f).then(() => {
					new Notice(`Projeye dönüştürüldü: ${res.basename}`);
				});
			});
			const unlinkBtn = actions.createEl('button', {
				cls: 'para-btn para-btn-sm para-btn-ghost',
				text: 'Bağı kaldır',
				attr: { type: 'button' },
			});
			unlinkBtn.addEventListener('click', () => {
				const f = plugin.app.vault.getAbstractFileByPath(res.path);
				if (!(f instanceof TFile)) return;
				void plugin.actions.setContainerArea(f, null);
			});
		}
	}

	// Linked non-Markdown files (PDFs, images, docs in Area/Resource/Project folders)
	const linkedProjectFolders = [...activeLinked, ...waitingLinked]
		.map((p) => projectFolderOf(p))
		.filter((f): f is string => Boolean(f));
	const areaAttachments = attachmentsInArea(snap, areaName, linkedProjectFolders);
	if (areaAttachments.length > 0) {
		const fGroup = parent.createDiv({ cls: 'para-group' });
		const fHead = fGroup.createDiv({ cls: 'para-group-head' });
		fHead.createSpan({ cls: 'para-label', text: 'Alan dosyaları (PDF, görsel, belge)' });
		fHead.createSpan({ cls: 'para-badge', text: String(areaAttachments.length) });
		const fList = fGroup.createDiv({ cls: 'para-agenda-list' });
		for (const att of areaAttachments) {
			renderAttachmentRow(fList, plugin, att, {
				metaParts: [att.subpath || att.parent],
			});
		}
	}

	// Collapsible archived history
	if (archivedLinked.length > 0) {
		const details = parent.createEl('details', { cls: 'para-details-group' });
		const summary = details.createEl('summary', { cls: 'para-details-summary' });
		summary.createSpan({ cls: 'para-label', text: 'Arşivlenmiş projeler' });
		summary.createSpan({ cls: 'para-badge', text: String(archivedLinked.length) });

		const list = details.createDiv({ cls: 'para-agenda-list' });
		for (const p of archivedLinked) {
			const row = list.createDiv({ cls: 'para-para-row' });
			const main = row.createDiv({ cls: 'para-para-main' });
			const tBtn = main.createEl('button', {
				cls: 'para-agenda-title para-agenda-title-done',
				text: p.basename,
				attr: { type: 'button' },
			});
			bindOpenFileHandlers(tBtn, plugin.app, p.path);
			const sub = [
				p.status === 'dropped' ? 'İptal' : 'Tamamlandı',
				p.archived ? `Arşiv ${p.archived}` : undefined,
			]
				.filter(Boolean)
				.join(' · ');
			main.createDiv({ cls: 'para-agenda-sub', text: sub });
		}
	}
}

function renderStandardCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	area: ContainerItem,
): void {
	const box = parent.createDiv({ cls: 'para-outcome-card' });
	box.createDiv({ cls: 'para-label', text: 'Korunan standart (standard)' });
	const row = box.createDiv({ cls: 'para-outcome-row' });
	const input = row.createEl('input', {
		cls: 'para-capture-input',
		attr: {
			type: 'text',
			placeholder: 'Bu alanda sürekli korumak istediğin standart nedir?',
			'aria-label': 'Korunan standart',
		},
	});
	const initial = area.standard ?? '';
	input.value = initial;

	const saveBtn = row.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		text: 'Kaydet',
		attr: { type: 'button' },
	});
	saveBtn.disabled = true;

	input.addEventListener('input', () => {
		const dirty = input.value.trim() !== initial;
		saveBtn.disabled = !dirty;
		saveBtn.toggleClass('para-btn-primary', dirty);
		saveBtn.toggleClass('para-btn-ghost', !dirty);
	});

	const save = async (): Promise<void> => {
		const file = plugin.app.vault.getAbstractFileByPath(area.path);
		if (!(file instanceof TFile)) return;
		const value = input.value.trim();
		if (value === initial) return;
		saveBtn.disabled = true;
		try {
			await plugin.actions.patch(file, { standard: value || undefined });
			new Notice('Alan standardı güncellendi.');
		} catch (error) {
			saveBtn.disabled = false;
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Kaydedilemedi: ${msg}`);
		}
	};

	saveBtn.addEventListener('click', () => void save());
	input.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void save();
		}
	});
}

function renderCompactProjectCard(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	project: ContainerItem,
	today: string,
): void {
	const progress = projectProgress(snap, project.path);
	const next = nextTask(snap, project.path);
	const openCount = openTasksOf(snap, project.path).length;
	const isWaiting = project.status === 'waiting';

	const card = parent.createDiv({
		cls:
			!isWaiting && openCount === 0 && progress.total === 0
				? 'para-project-card para-project-card-stuck'
				: 'para-project-card',
	});

	const head = card.createDiv({ cls: 'para-project-card-head' });
	const titleBtn = head.createEl('button', {
		cls: 'para-project-card-title',
		text: project.basename,
		attr: { type: 'button' },
	});
	titleBtn.addEventListener('click', (evt) => {
		if (evt.metaKey || evt.ctrlKey) {
			void openVaultFile(plugin.app, project.path, evt);
			return;
		}
		plugin.openProjectDetail(project.path);
	});

	const badges = head.createDiv({ cls: 'para-inbox-meta' });
	badges.createSpan({
		cls: isWaiting ? 'para-chip para-chip-muted' : 'para-chip para-chip-ok',
		text: isWaiting ? 'Beklemede' : 'Aktif',
	});
	if (project.due) {
		const due = formatDueBadge(project.due, today);
		badges.createSpan({
			cls: due.urgent ? 'para-chip para-chip-warn' : 'para-chip',
			text: due.text,
		});
	}

	const progRow = card.createDiv({ cls: 'para-progress-row' });
	const track = progRow.createDiv({ cls: 'para-progress-track' });
	const fill = track.createDiv({ cls: 'para-progress-fill' });
	fill.setCssStyles({ width: `${Math.round(progress.ratio * 100)}%` });
	progRow.createSpan({
		cls: 'para-meta-text',
		text: `${progress.done}/${progress.total}`,
	});

	if (next) {
		const nr = card.createDiv({ cls: 'para-project-next' });
		nr.createSpan({ cls: 'para-project-next-label', text: 'Sonraki:' });
		const nt = nr.createEl('button', {
			cls: 'para-project-next-title',
			text: next.basename,
			attr: { type: 'button' },
		});
		bindOpenFileHandlers(nt, plugin.app, next.path);
	}
}

async function fillNoteExcerpt(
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
		target.createDiv({ cls: 'para-label', text: 'Alan notu özeti' });
		target.createDiv({ cls: 'para-inbox-excerpt', text: excerpt });
	} catch {
		if (target.isConnected) target.remove();
	}
}

function addMetric(parent: HTMLElement, label: string, value: string): void {
	const box = parent.createDiv({ cls: 'para-metric' });
	box.createDiv({ cls: 'para-metric-val', text: value });
	box.createDiv({ cls: 'para-label', text: label });
}

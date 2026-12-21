import { Notice, setIcon } from 'obsidian';
import {
	closedButNotArchived,
	itemsWithSchemaIssues,
	openTasksOf,
	placementIssues,
	type ParaSnapshot,
} from '../../data/selectors';
import type ParaCommandPlugin from '../../main';
import { CloseProjectModal } from '../../ui/CloseProjectModal';
import { bindOpenFileHandlers } from '../../utils/openFile';
import { renderEmptyState, renderHero } from './hero';

/**
 * Renders the system health panel (roadmap C9 & C12): misplaced notes
 * (never auto-moved when changed externally), YAML schema warnings, and
 * closed projects awaiting archive.
 */
export function renderHealthView(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	onBack: () => void,
): void {
	const misplaced = placementIssues(snap, plugin.settings.folders);
	const schemaItems = itemsWithSchemaIssues(snap);
	const pendingArchive = closedButNotArchived(snap);
	const total = misplaced.length + schemaItems.length + pendingArchive.length;

	const topBar = parent.createDiv({ cls: 'para-detail-topbar' });
	const backBtn = topBar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-ghost',
		attr: { type: 'button' },
	});
	const backIcon = backBtn.createSpan({ cls: 'para-btn-icon' });
	setIcon(backIcon, 'arrow-left');
	backBtn.createSpan({ text: 'Geri' });
	backBtn.addEventListener('click', onBack);

	renderHero(parent, {
		heading: 'SAĞLIK',
		subtitle:
			total === 0
				? 'Tüm notlar PARA şemasına ve klasör düzenine uygun'
				: `${misplaced.length} yanlış klasör · ${schemaItems.length} şema uyarısı · ${pendingArchive.length} arşiv bekliyor`,
	});

	if (total === 0) {
		renderEmptyState(parent, {
			title: 'Sistem tertemiz',
			description:
				'Dışarıdan veya AI ajanıyla yapılan değişikliklerde kural dışı bir kayıt bulunmadı.',
		});
		return;
	}

	// Misplaced files / folders
	if (misplaced.length > 0) {
		const group = parent.createDiv({ cls: 'para-group' });
		const head = group.createDiv({ cls: 'para-group-head para-group-head-split' });
		const left = head.createDiv({ cls: 'para-group-head-left' });
		left.createSpan({ cls: 'para-label', text: 'Yanlış klasörde' });
		left.createSpan({ cls: 'para-badge para-badge-accent', text: String(misplaced.length) });

		const fixAllBtn = head.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			text: 'Tümünü düzelt',
			attr: { type: 'button' },
		});
		fixAllBtn.addEventListener('click', () => {
			fixAllBtn.disabled = true;
			void (async () => {
				let ok = 0;
				for (const { fix } of misplaced) {
					try {
						await plugin.actions.applyFix(fix);
						ok++;
					} catch (error) {
						console.error('[para-command] applyFix failed', error);
					}
				}
				new Notice(`${ok} kayıt doğru klasöre taşındı.`);
			})();
		});

		const list = group.createDiv({ cls: 'para-inbox-list' });
		for (const { item, fix } of misplaced) {
			const card = list.createDiv({ cls: 'para-inbox-card' });
			const row = card.createDiv({ cls: 'para-inbox-head' });
			const titleBtn = row.createEl('button', {
				cls: 'para-inbox-title',
				text: item.basename,
				attr: { type: 'button' },
			});
			bindOpenFileHandlers(titleBtn, plugin.app, item.path);

			const fixBtn = row.createEl('button', {
				cls: 'para-btn para-btn-sm para-btn-primary',
				text: 'Düzelt',
				attr: { type: 'button' },
			});
			fixBtn.addEventListener('click', () => {
				fixBtn.disabled = true;
				void plugin.actions
					.applyFix(fix)
					.then(() => {
						new Notice(`Taşındı → ${fix.targetPath}`);
					})
					.catch((error: unknown) => {
						fixBtn.disabled = false;
						const msg = error instanceof Error ? error.message : String(error);
						new Notice(`Taşınamadı: ${msg}`);
					});
			});

			card.createDiv({ cls: 'para-meta-text', text: fix.reason });
			card.createDiv({
				cls: 'para-health-path',
				text: `${fix.sourcePath} → ${fix.targetPath}`,
			});
		}
	}

	// Schema warnings
	if (schemaItems.length > 0) {
		const group = parent.createDiv({ cls: 'para-group' });
		const head = group.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Şema uyarıları' });
		head.createSpan({ cls: 'para-badge para-badge-accent', text: String(schemaItems.length) });

		const list = group.createDiv({ cls: 'para-inbox-list' });
		for (const item of schemaItems) {
			const card = list.createDiv({ cls: 'para-inbox-card' });
			const row = card.createDiv({ cls: 'para-inbox-head' });
			const titleBtn = row.createEl('button', {
				cls: 'para-inbox-title',
				text: item.basename,
				attr: { type: 'button' },
			});
			bindOpenFileHandlers(titleBtn, plugin.app, item.path);

			const openBtn = row.createEl('button', {
				cls: 'para-btn para-btn-sm',
				text: 'Notu aç',
				attr: { type: 'button' },
			});
			bindOpenFileHandlers(openBtn, plugin.app, item.path);

			const issueList = card.createDiv({ cls: 'para-issue-list' });
			for (const issue of item.issues) {
				const line = issueList.createDiv({ cls: 'para-issue-line' });
				line.createSpan({ cls: 'para-chip para-chip-warn', text: issue.field });
				line.createSpan({ cls: 'para-meta-text', text: issue.message });
			}
		}
	}

	// Closed but not archived
	if (pendingArchive.length > 0) {
		const group = parent.createDiv({ cls: 'para-group' });
		const head = group.createDiv({ cls: 'para-group-head' });
		head.createSpan({ cls: 'para-label', text: 'Arşivlenmeyi bekleyen projeler' });
		head.createSpan({ cls: 'para-badge', text: String(pendingArchive.length) });

		const list = group.createDiv({ cls: 'para-inbox-list' });
		for (const project of pendingArchive) {
			const card = list.createDiv({ cls: 'para-inbox-card' });
			const row = card.createDiv({ cls: 'para-inbox-head' });
			row.createSpan({ cls: 'para-card-title', text: project.basename });

			const btn = row.createEl('button', {
				cls: 'para-btn para-btn-sm para-btn-primary',
				text: 'Arşive taşı',
				attr: { type: 'button' },
			});
			btn.addEventListener('click', () => {
				new CloseProjectModal(
					plugin.app,
					plugin,
					project,
					openTasksOf(snap, project.path).length,
				).open();
			});
		}
	}
}

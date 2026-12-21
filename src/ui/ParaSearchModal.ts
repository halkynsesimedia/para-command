import { App, FuzzySuggestModal, TFile } from 'obsidian';
import { DISTILL_LABELS } from '../data/resurface';
import { projectOf, type ParaSnapshot } from '../data/selectors';
import type ParaCommandPlugin from '../main';
import type { ParaItem } from '../types';

/**
 * Fast command-style search modal (`Ctrl+K`) over all indexed PARA items.
 * Keeps active work ranked strictly ahead of `Archive` (cold storage) so
 * archived notes never crowd daily search while staying instantly reachable.
 */
export class ParaSearchModal extends FuzzySuggestModal<ParaItem> {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
	) {
		super(app);
		this.setPlaceholder('Proje, görev, alan, kaynak veya arşiv ara…');
		this.setInstructions([
			{ command: '↑↓', purpose: 'seç' },
			{ command: 'enter', purpose: 'aç' },
			{ command: 'esc', purpose: 'kapat' },
		]);
	}

	getItems(): ParaItem[] {
		const snap = this.plugin.index.snapshot();
		return [...snap.byPath.values()].sort((a, b) => {
			const aArch = a.kind === 'container' && a.para === 'archive' ? 1 : 0;
			const bArch = b.kind === 'container' && b.para === 'archive' ? 1 : 0;
			if (aArch !== bArch) return aArch - bArch;
			return b.mtime - a.mtime;
		});
	}

	getItemText(item: ParaItem): string {
		const snap = this.plugin.index.snapshot();
		const extra =
			item.kind === 'task'
				? projectOf(snap, item)?.basename ?? 'Görev'
				: item.para;
		return `${item.basename} ${extra}`;
	}

	renderSuggestion(value: { item: ParaItem }, el: HTMLElement): void {
		const item = value.item;
		const snap: ParaSnapshot = this.plugin.index.snapshot();
		const isArchived = item.kind === 'container' && item.para === 'archive';
		const row = el.createDiv({
			cls: isArchived ? 'para-search-item para-search-archived' : 'para-search-item',
		});
		const left = row.createDiv({ cls: 'para-search-left' });
		const titleLine = left.createDiv({ cls: 'para-search-row' });
		titleLine.createSpan({ text: item.basename });
		if (isArchived) {
			titleLine.createSpan({ cls: 'para-search-tag', text: 'Arşiv' });
		} else if (item.kind === 'container' && item.para === 'resource' && item.distill === 'evergreen') {
			titleLine.createSpan({ cls: 'para-search-tag para-search-tag-core', text: 'Çekirdek' });
		}

		const meta =
			item.kind === 'task'
				? `Görev · ${projectOf(snap, item)?.basename ?? 'Projesiz'}`
				: item.para === 'project'
					? `Proje${item.areaLink ? ` · ${item.areaLink}` : ''}`
					: item.para === 'area'
						? 'Alan'
						: item.para === 'resource'
							? `Kaynak · ${DISTILL_LABELS[item.distill ?? 'raw']}`
							: item.para === 'archive'
								? `Arşiv${item.archived ? ` · ${item.archived}` : ''}`
								: 'Inbox';
		left.createDiv({ cls: 'para-suggest-meta', text: meta });
	}

	onChooseItem(item: ParaItem): void {
		if (item.kind === 'container' && item.para === 'project') {
			this.plugin.openProjectDetail(item.path);
			return;
		}
		if (item.kind === 'container' && item.para === 'area') {
			this.plugin.openAreaDetail(item.path);
			return;
		}
		if (item.kind === 'container' && item.para === 'inbox') {
			this.plugin.setActiveTab('inbox');
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(item.path);
		if (file instanceof TFile) {
			void this.app.workspace.getLeaf('tab').openFile(file);
		}
	}
}

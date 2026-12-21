import { App, FuzzySuggestModal, TFile } from 'obsidian';
import { DISTILL_LABELS } from '../data/resurface';
import { projectOf, type ParaSnapshot } from '../data/selectors';
import type ParaCommandPlugin from '../main';
import type { AttachmentItem, ParaItem } from '../types';
import { formatFileSize } from '../utils/format';

type SearchEntry = ParaItem | AttachmentItem;

/**
 * Fast command-style search modal (`Ctrl+K`) over all indexed PARA notes
 * and non-Markdown attachments (PDF, images, docs). Keeps active work ranked
 * strictly ahead of `Archive` (cold storage).
 */
export class ParaSearchModal extends FuzzySuggestModal<SearchEntry> {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
	) {
		super(app);
		this.setPlaceholder('Proje, görev, alan, kaynak, PDF/görsel veya arşiv ara…');
		this.setInstructions([
			{ command: '↑↓', purpose: 'seç' },
			{ command: 'enter', purpose: 'aç' },
			{ command: 'esc', purpose: 'kapat' },
		]);
	}

	getItems(): SearchEntry[] {
		const snap = this.plugin.index.snapshot();
		const all: SearchEntry[] = [...snap.byPath.values(), ...snap.attachments];
		return all.sort((a, b) => {
			const aArch = a.kind !== 'task' && a.para === 'archive' ? 1 : 0;
			const bArch = b.kind !== 'task' && b.para === 'archive' ? 1 : 0;
			if (aArch !== bArch) return aArch - bArch;
			return b.mtime - a.mtime;
		});
	}

	getItemText(item: SearchEntry): string {
		if (item.kind === 'attachment') {
			return `${item.name} ${item.extension} ${item.subpath ?? ''} ${item.para}`;
		}
		const snap = this.plugin.index.snapshot();
		const extra =
			item.kind === 'task'
				? projectOf(snap, item)?.basename ?? 'Görev'
				: item.para;
		return `${item.basename} ${extra}`;
	}

	renderSuggestion(value: { item: SearchEntry }, el: HTMLElement): void {
		const item = value.item;
		const snap: ParaSnapshot = this.plugin.index.snapshot();
		const isArchived = item.kind !== 'task' && item.para === 'archive';
		const row = el.createDiv({
			cls: isArchived ? 'para-search-item para-search-archived' : 'para-search-item',
		});
		const left = row.createDiv({ cls: 'para-search-left' });
		const titleLine = left.createDiv({ cls: 'para-search-row' });
		titleLine.createSpan({
			text: item.kind === 'attachment' ? item.name : item.basename,
		});
		if (isArchived) {
			titleLine.createSpan({ cls: 'para-search-tag', text: 'Arşiv' });
		} else if (item.kind === 'attachment' && item.extension) {
			titleLine.createSpan({
				cls: 'para-search-tag',
				text: item.extension.toUpperCase(),
			});
		} else if (item.kind === 'container' && item.para === 'resource' && item.distill === 'evergreen') {
			titleLine.createSpan({ cls: 'para-search-tag para-search-tag-core', text: 'Çekirdek' });
		}

		const meta =
			item.kind === 'attachment'
				? `Dosya · ${formatFileSize(item.size)} · ${item.parent}`
				: item.kind === 'task'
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

	onChooseItem(item: SearchEntry): void {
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

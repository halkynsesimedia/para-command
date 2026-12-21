import { App, FuzzySuggestModal, Notice, TFile } from 'obsidian';
import { projects } from '../data/selectors';
import type ParaCommandPlugin from '../main';
import type { ContainerItem } from '../types';
import { NewProjectModal } from './NewProjectModal';

type PickerChoice =
	| { kind: 'project'; item: ContainerItem }
	| { kind: 'new'; name: string }
	| { kind: 'none' };

/**
 * Fuzzy project selector used when converting an inbox note to a task
 * or linking an unassigned task. Includes "+ Yeni proje" and an option
 * to leave the task unassigned.
 */
export class ProjectPickerModal extends FuzzySuggestModal<PickerChoice> {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
		private readonly onPick: (project: TFile | null) => void | Promise<void>,
		private readonly allowUnassigned = true,
	) {
		super(app);
		this.setPlaceholder('Proje seçin veya yeni proje adı yazın…');
		this.setInstructions([
			{ command: '↑↓', purpose: 'seç' },
			{ command: 'enter', purpose: 'onayla' },
			{ command: 'esc', purpose: 'vazgeç' },
		]);
	}

	getItems(): PickerChoice[] {
		const snap = this.plugin.index.snapshot();
		const list = projects(snap)
			.filter((p) => p.status === 'active' || p.status === 'waiting')
			.sort((a, b) => {
				if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
				return a.basename.localeCompare(b.basename);
			});

		const choices: PickerChoice[] = list.map((item) => ({ kind: 'project', item }));
		if (this.allowUnassigned) {
			choices.push({ kind: 'none' });
		}
		choices.push({ kind: 'new', name: '' });
		return choices;
	}

	getItemText(choice: PickerChoice): string {
		if (choice.kind === 'project') {
			return choice.item.status === 'waiting'
				? `${choice.item.basename} (beklemede)`
				: choice.item.basename;
		}
		if (choice.kind === 'none') return 'Projesiz görev olarak bırak';
		const query = this.inputEl.value.trim();
		return query ? `+ Yeni proje: ${query}` : '+ Yeni proje oluştur';
	}

	renderSuggestion(
		value: { item: PickerChoice },
		el: HTMLElement,
	): void {
		const choice = value.item;
		if (choice.kind === 'project') {
			el.createDiv({ text: choice.item.basename });
			const meta = [
				choice.item.status === 'waiting' ? 'Beklemede' : 'Aktif',
				choice.item.areaLink,
				choice.item.due ? `Hedef: ${choice.item.due}` : undefined,
			]
				.filter(Boolean)
				.join(' · ');
			el.createDiv({ cls: 'para-suggest-meta', text: meta });
			return;
		}
		if (choice.kind === 'none') {
			el.createDiv({ text: 'Projesiz görev olarak bırak' });
			el.createDiv({
				cls: 'para-suggest-meta',
				text: `${this.plugin.settings.folders.inbox}/${this.plugin.settings.folders.tasks} içinde kalır`,
			});
			return;
		}
		const query = this.inputEl.value.trim();
		el.createDiv({
			cls: 'para-suggest-accent',
			text: query ? `+ Yeni proje: ${query}` : '+ Yeni proje oluştur',
		});
		el.createDiv({
			cls: 'para-suggest-meta',
			text: 'Yeni proje açıp görevi altına taşır',
		});
	}

	onChooseItem(choice: PickerChoice): void {
		if (choice.kind === 'none') {
			void this.onPick(null);
			return;
		}
		if (choice.kind === 'new') {
			const query = this.inputEl.value.trim();
			new NewProjectModal(this.app, this.plugin, {
				initialName: query,
				onCreated: (file) => this.onPick(file),
			}).open();
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(choice.item.path);
		if (!(file instanceof TFile)) {
			new Notice('Proje dosyası bulunamadı.');
			return;
		}
		void this.onPick(file);
	}
}

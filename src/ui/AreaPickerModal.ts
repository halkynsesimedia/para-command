import { App, FuzzySuggestModal, Notice } from 'obsidian';
import { areas, implicitAreaNames } from '../data/selectors';
import type ParaCommandPlugin from '../main';

type AreaChoice =
	| { kind: 'area'; name: string; hasNote: boolean }
	| { kind: 'new'; name: string }
	| { kind: 'none' };

/**
 * Fuzzy Area picker (U1 / U4). Lists existing Area notes and implicit area
 * names referenced by projects, allows creating a brand-new Area note, and
 * optionally unlinking the current Area.
 */
export class AreaPickerModal extends FuzzySuggestModal<AreaChoice> {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
		private readonly onPick: (areaName: string | null) => void | Promise<void>,
		private readonly allowNone = true,
	) {
		super(app);
		this.setPlaceholder('Alan seçin veya yeni alan adı yazın…');
		this.setInstructions([
			{ command: '↑↓', purpose: 'seç' },
			{ command: 'enter', purpose: 'onayla' },
			{ command: 'esc', purpose: 'vazgeç' },
		]);
	}

	getItems(): AreaChoice[] {
		const snap = this.plugin.index.snapshot();
		const realAreas: AreaChoice[] = areas(snap).map((a) => ({
			kind: 'area',
			name: a.basename,
			hasNote: true,
		}));
		const implAreas: AreaChoice[] = implicitAreaNames(snap).map((name) => ({
			kind: 'area',
			name,
			hasNote: false,
		}));

		const choices: AreaChoice[] = [...realAreas, ...implAreas];
		if (this.allowNone) {
			choices.push({ kind: 'none' });
		}
		choices.push({ kind: 'new', name: '' });
		return choices;
	}

	getItemText(choice: AreaChoice): string {
		if (choice.kind === 'area') return choice.name;
		if (choice.kind === 'none') return 'Alan bağını kaldır';
		const query = this.inputEl.value.trim();
		return query ? `+ Yeni alan oluştur: ${query}` : '+ Yeni alan oluştur';
	}

	renderSuggestion(value: { item: AreaChoice }, el: HTMLElement): void {
		const choice = value.item;
		if (choice.kind === 'area') {
			el.createDiv({ text: choice.name });
			el.createDiv({
				cls: 'para-suggest-meta',
				text: choice.hasNote ? 'Alan notu mevcut' : 'Örtük alan (notu henüz yok)',
			});
			return;
		}
		if (choice.kind === 'none') {
			el.createDiv({ text: 'Alan bağını kaldır' });
			el.createDiv({
				cls: 'para-suggest-meta',
				text: 'Proje/kaynak herhangi bir alana bağlı olmaz',
			});
			return;
		}
		const query = this.inputEl.value.trim();
		el.createDiv({
			cls: 'para-suggest-accent',
			text: query ? `+ Yeni alan: ${query}` : '+ Yeni alan oluştur',
		});
		el.createDiv({
			cls: 'para-suggest-meta',
			text: `${this.plugin.settings.folders.areas}/ altında yeni alan notu oluşturur`,
		});
	}

	onChooseItem(choice: AreaChoice): void {
		if (choice.kind === 'none') {
			void this.onPick(null);
			return;
		}
		if (choice.kind === 'area') {
			void this.onPick(choice.name);
			return;
		}
		const query = this.inputEl.value.trim();
		if (!query) {
			new Notice('Yeni alan için bir isim yazın.');
			return;
		}
		void this.plugin.actions
			.createContainer('area', query)
			.then(async (file) => {
				new Notice(`Alan oluşturuldu: ${file.basename}`);
				await this.onPick(file.basename);
			})
			.catch((error: unknown) => {
				const msg = error instanceof Error ? error.message : String(error);
				new Notice(`Alan oluşturulamadı: ${msg}`);
			});
	}
}

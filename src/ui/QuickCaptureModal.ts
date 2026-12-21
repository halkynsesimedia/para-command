import { App, Modal, Notice } from 'obsidian';
import type ParaCommandPlugin from '../main';

/**
 * Lightweight modal for capturing a thought directly into `0 Inbox/`
 * as a `para: inbox` markdown note.
 */
export class QuickCaptureModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl, modalEl } = this;
		modalEl.addClass('para-modal-shell');
		contentEl.empty();
		contentEl.addClass('para-ui', 'para-modal');

		contentEl.createEl('h2', { cls: 'para-modal-title', text: 'Hızlı yakala' });
		contentEl.createEl('p', {
			cls: 'para-modal-desc',
			text: 'İlk satır not başlığı olur; sonraki satırlar gövdeye yazılır.',
		});

		const textarea = contentEl.createEl('textarea', {
			cls: 'para-input para-textarea',
			attr: {
				placeholder: 'Bir fikir, görev veya not yazın…',
				rows: '4',
			},
		});

		const actions = contentEl.createDiv({ cls: 'para-modal-actions' });
		const cancelBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-ghost',
			text: 'Vazgeç',
			attr: { type: 'button' },
		});
		cancelBtn.addEventListener('click', () => this.close());

		const saveBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-primary',
			text: "Inbox'a gönder",
			attr: { type: 'button' },
		});

		const submit = async (): Promise<void> => {
			const value = textarea.value.trim();
			if (!value) {
				textarea.focus();
				return;
			}
			saveBtn.disabled = true;
			try {
				const file = await this.plugin.actions.capture(value);
				new Notice(`Inbox'a kaydedildi: ${file.basename}`);
				this.close();
			} catch (error) {
				saveBtn.disabled = false;
				const msg = error instanceof Error ? error.message : String(error);
				new Notice(`Kaydedilemedi: ${msg}`);
			}
		};

		saveBtn.addEventListener('click', () => {
			void submit();
		});

		textarea.addEventListener('keydown', (evt: KeyboardEvent) => {
			if (evt.key === 'Enter' && (evt.metaKey || evt.ctrlKey)) {
				evt.preventDefault();
				void submit();
			}
		});

		window.setTimeout(() => textarea.focus(), 10);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

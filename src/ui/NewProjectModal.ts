import { App, Modal, Notice, TFile } from 'obsidian';
import { DISTILL_LABELS, findRelatedNotes } from '../data/resurface';
import { allAreaNames } from '../data/selectors';
import type ParaCommandPlugin from '../main';

export interface NewProjectModalOptions {
	initialName?: string;
	initialArea?: string;
	/** Resource/Archive notes to pre-select as references inside the new project body. */
	initialLinks?: Array<{ path: string; basename: string }>;
	onCreated?: (file: TFile) => void | Promise<void>;
}

/**
 * Project Kickoff modal:
 * - Suggests existing Areas via `<datalist>`
 * - Resurfaces matching `Resources` and past `Archive` projects in real time
 *   so new projects never start from a blank slate (Tiago Forte kickoff).
 * - Selected related notes are linked inside the newly created project's body.
 */
export class NewProjectModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
		private readonly options: NewProjectModalOptions = {},
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl, modalEl } = this;
		modalEl.addClass('para-modal-shell');
		contentEl.empty();
		contentEl.addClass('para-ui', 'para-modal');

		contentEl.createEl('h2', { cls: 'para-modal-title', text: 'Yeni proje' });
		contentEl.createEl('p', {
			cls: 'para-modal-desc',
			text: 'Proje kendi klasöründe oluşturulur ve görevleri altındaki Tasks klasöründe tutulur.',
		});

		const nameInput = this.addField(contentEl, 'Proje adı', {
			placeholder: 'Örn. Web sitesi yenileme',
			value: this.options.initialName ?? '',
		});
		const outcomeInput = this.addField(contentEl, 'Bitti tanımı (outcome)', {
			placeholder: 'İsteğe bağlı — bu proje ne zaman bitmiş sayılır?',
		});
		const areaInput = this.addField(contentEl, 'Alan (area)', {
			placeholder: 'İsteğe bağlı — örn. Ürün, Sağlık',
			value: this.options.initialArea ?? '',
			listId: 'para-area-datalist',
		});
		const datalist = contentEl.createEl('datalist', {
			attr: { id: 'para-area-datalist' },
		});
		for (const areaName of allAreaNames(this.plugin.index.snapshot())) {
			datalist.createEl('option', { attr: { value: areaName } });
		}
		const dueInput = this.addField(contentEl, 'Hedef tarih', {
			type: 'date',
		});

		// Live resurfacing section (Resources + Archive + initial pinned references)
		const initialRefs = this.options.initialLinks ?? [];
		const selectedLinks = new Map<string, string>(); // path -> wiki link target
		for (const ref of initialRefs) {
			const linkTarget = ref.path.endsWith('.md') ? ref.basename : ref.path;
			selectedLinks.set(ref.path, linkTarget);
		}
		const resurfaceBox = contentEl.createDiv({ cls: 'para-rescue-box is-hidden' });
		const snap = this.plugin.index.snapshot();

		const renderResurface = (): void => {
			resurfaceBox.empty();
			const { resources, archives } = findRelatedNotes(snap, {
				query: nameInput.value,
				area: areaInput.value,
				limit: 4,
			});
			const pinnedOnly = initialRefs.filter(
				(ref) =>
					!resources.some((r) => r.path === ref.path) &&
					!archives.some((a) => a.path === ref.path),
			);
			if (pinnedOnly.length === 0 && resources.length === 0 && archives.length === 0) {
				resurfaceBox.addClass('is-hidden');
				return;
			}
			resurfaceBox.removeClass('is-hidden');
			resurfaceBox.createDiv({
				cls: 'para-label',
				text: 'Boş sayfadan başlama — ilgili kaynaklar ve arşiv',
			});
			const list = resurfaceBox.createDiv({ cls: 'para-rescue-list' });

			for (const ref of pinnedOnly) {
				const linkTarget = ref.path.endsWith('.md') ? ref.basename : ref.path;
				const row = list.createEl('label', { cls: 'para-rescue-item' });
				const cb = row.createEl('input', { attr: { type: 'checkbox' } });
				cb.checked = selectedLinks.has(ref.path);
				cb.addEventListener('change', () => {
					if (cb.checked) selectedLinks.set(ref.path, linkTarget);
					else selectedLinks.delete(ref.path);
				});
				const info = row.createSpan({ cls: 'para-rescue-info' });
				info.createSpan({ cls: 'para-rescue-name', text: ref.basename });
				info.createSpan({
					cls: 'para-meta-text',
					text: 'Seçili referans',
				});
			}

			for (const res of resources) {
				const row = list.createEl('label', { cls: 'para-rescue-item' });
				const cb = row.createEl('input', { attr: { type: 'checkbox' } });
				cb.checked = selectedLinks.has(res.path);
				cb.addEventListener('change', () => {
					if (cb.checked) selectedLinks.set(res.path, res.basename);
					else selectedLinks.delete(res.path);
				});
				const info = row.createSpan({ cls: 'para-rescue-info' });
				info.createSpan({ cls: 'para-rescue-name', text: res.basename });
				info.createSpan({
					cls: 'para-meta-text',
					text: `Kaynak · ${DISTILL_LABELS[res.distill ?? 'raw']}`,
				});
			}

			for (const arch of archives) {
				const row = list.createEl('label', { cls: 'para-rescue-item' });
				const cb = row.createEl('input', { attr: { type: 'checkbox' } });
				cb.checked = selectedLinks.has(arch.path);
				cb.addEventListener('change', () => {
					if (cb.checked) selectedLinks.set(arch.path, arch.basename);
					else selectedLinks.delete(arch.path);
				});
				const info = row.createSpan({ cls: 'para-rescue-info' });
				info.createSpan({ cls: 'para-rescue-name', text: arch.basename });
				info.createSpan({
					cls: 'para-meta-text',
					text: arch.archived ? `Arşiv · ${arch.archived}` : 'Arşiv',
				});
			}
		};

		nameInput.addEventListener('input', renderResurface);
		areaInput.addEventListener('input', renderResurface);
		renderResurface();

		const actions = contentEl.createDiv({ cls: 'para-modal-actions' });
		const cancelBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-ghost',
			text: 'Vazgeç',
			attr: { type: 'button' },
		});
		cancelBtn.addEventListener('click', () => this.close());

		const createBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-primary',
			text: 'Proje oluştur',
			attr: { type: 'button' },
		});

		const submit = async (): Promise<void> => {
			const name = nameInput.value.trim();
			if (!name) {
				nameInput.focus();
				return;
			}
			createBtn.disabled = true;
			try {
				const refs = [...selectedLinks.values()];
				const body =
					refs.length > 0
						? `## İlgili kaynaklar ve geçmiş\n\n${refs.map((r) => `- [[${r}]]`).join('\n')}\n`
						: undefined;
				const file = await this.plugin.actions.createProject(name, {
					outcome: outcomeInput.value.trim() || undefined,
					area: areaInput.value.trim() || undefined,
					due: dueInput.value.trim() || undefined,
					body,
				});
				new Notice(`Proje oluşturuldu: ${file.basename}`);
				this.close();
				if (this.options.onCreated) {
					await this.options.onCreated(file);
				}
			} catch (error) {
				createBtn.disabled = false;
				const msg = error instanceof Error ? error.message : String(error);
				new Notice(`Proje oluşturulamadı: ${msg}`);
			}
		};

		createBtn.addEventListener('click', () => {
			void submit();
		});

		const onKey = (evt: KeyboardEvent): void => {
			if (evt.key === 'Enter' && (evt.metaKey || evt.ctrlKey || evt.target === nameInput)) {
				evt.preventDefault();
				void submit();
			}
		};
		contentEl.addEventListener('keydown', onKey);

		window.setTimeout(() => {
			nameInput.focus();
			nameInput.select();
		}, 10);
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private addField(
		parent: HTMLElement,
		label: string,
		attrs: { placeholder?: string; value?: string; type?: string; listId?: string },
	): HTMLInputElement {
		const group = parent.createDiv({ cls: 'para-field' });
		group.createEl('label', { cls: 'para-label', text: label });
		const input = group.createEl('input', {
			cls: 'para-input',
			attr: {
				type: attrs.type ?? 'text',
				...(attrs.placeholder ? { placeholder: attrs.placeholder } : {}),
				...(attrs.listId ? { list: attrs.listId } : {}),
			},
		});
		if (attrs.value) input.value = attrs.value;
		return input;
	}
}

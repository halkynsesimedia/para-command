import { App, Modal, Notice, TFile, TFolder } from 'obsidian';
import { isFolderNote } from '../data/paths';
import type ParaCommandPlugin from '../main';
import type { ContainerItem } from '../types';

/**
 * Tiago Forte Project Shutdown modal:
 * 1. Offers to rescue reusable notes/templates/tasks from the project folder
 *    into `3 Resources/` (Intermediate Packets) before archiving.
 * 2. Lets the user complete -> archive, cancel -> archive, or demote the
 *    project directly to a `Resource`.
 */
export class CloseProjectModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
		private readonly project: ContainerItem,
		private readonly openTaskCount: number,
		private readonly onClosed?: () => void,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl, modalEl } = this;
		modalEl.addClass('para-modal-shell');
		contentEl.empty();
		contentEl.addClass('para-ui', 'para-modal');

		contentEl.createEl('h2', {
			cls: 'para-modal-title',
			text: `Projeyi kapat: ${this.project.basename}`,
		});

		const archiveName = this.plugin.settings.folders.archive;
		const resourcesName = this.plugin.settings.folders.resources;
		contentEl.createEl('p', {
			cls: 'para-modal-desc',
			text: `Proje notu ve görev klasörü birlikte "${archiveName}/" altına taşınır. Bağlantılar Obsidian tarafından güncellenir.`,
		});

		if (this.openTaskCount > 0) {
			const warn = contentEl.createDiv({ cls: 'para-banner para-banner-warn' });
			warn.setText(
				`Bu projede hâlâ ${this.openTaskCount} açık görev var. Arşivlendiğinde aktif listelerden gizlenirler.`,
			);
		}

		// Intermediate Packets: rescueable files inside the project folder
		const selectedRescue = new Set<string>();
		const candidates = this.getRescueableFiles();
		if (candidates.length > 0) {
			const rescueBox = contentEl.createDiv({ cls: 'para-rescue-box' });
			rescueBox.createDiv({
				cls: 'para-label',
				text: `Tekrar kullanılacakları "${resourcesName}/" altına kurtar`,
			});
			rescueBox.createEl('p', {
				cls: 'para-meta-text',
				text: 'Gelecekteki projelerde işine yarayacak şablon, araştırma veya taslakları işaretle.',
			});
			const list = rescueBox.createDiv({ cls: 'para-rescue-list' });
			for (const f of candidates) {
				const row = list.createEl('label', { cls: 'para-rescue-item' });
				const cb = row.createEl('input', { attr: { type: 'checkbox' } });
				cb.addEventListener('change', () => {
					if (cb.checked) selectedRescue.add(f.path);
					else selectedRescue.delete(f.path);
				});
				const info = row.createSpan({ cls: 'para-rescue-info' });
				info.createSpan({
					cls: 'para-rescue-name',
					text: f.extension === 'md' ? f.basename : f.name,
				});
				const rel = f.path.replace(`${this.project.parent}/`, '');
				if (rel !== f.name) {
					info.createSpan({ cls: 'para-meta-text', text: rel });
				}
			}
		}

		const actions = contentEl.createDiv({ cls: 'para-modal-actions' });
		const cancelBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-ghost',
			text: 'Vazgeç',
			attr: { type: 'button' },
		});
		cancelBtn.addEventListener('click', () => this.close());

		const demoteBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-ghost',
			text: 'Kaynağa indirge',
			attr: { type: 'button', title: 'Projeyi arşivlemek yerine referans kaynağına dönüştür' },
		});

		const dropBtn = actions.createEl('button', {
			cls: 'para-btn',
			text: 'İptal → arşiv',
			attr: { type: 'button' },
		});
		const doneBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-primary',
			text: 'Tamamlandı → arşiv',
			attr: { type: 'button' },
		});

		const disableAll = (disabled: boolean): void => {
			demoteBtn.disabled = disabled;
			dropBtn.disabled = disabled;
			doneBtn.disabled = disabled;
		};

		const run = async (status: 'done' | 'dropped'): Promise<void> => {
			const file = this.app.vault.getAbstractFileByPath(this.project.path);
			if (!(file instanceof TFile)) {
				new Notice('Proje dosyası bulunamadı.');
				return;
			}
			disableAll(true);
			try {
				const rescued = await this.plugin.actions.closeProject(file, status, {
					rescuePaths: [...selectedRescue],
					areaLink: this.project.areaLink,
				});
				const rescueNote =
					rescued > 0 ? ` (${rescued} kayıt kaynaklara kurtarıldı)` : '';
				new Notice(
					status === 'done'
						? `Proje tamamlanıp arşivlendi: ${this.project.basename}${rescueNote}`
						: `Proje iptal edilip arşivlendi: ${this.project.basename}${rescueNote}`,
				);
				this.close();
				this.onClosed?.();
			} catch (error) {
				disableAll(false);
				const msg = error instanceof Error ? error.message : String(error);
				new Notice(`Proje kapatılamadı: ${msg}`);
			}
		};

		demoteBtn.addEventListener('click', () => {
			const file = this.app.vault.getAbstractFileByPath(this.project.path);
			if (!(file instanceof TFile)) {
				new Notice('Proje dosyası bulunamadı.');
				return;
			}
			disableAll(true);
			void this.plugin.actions
				.demoteProjectToResource(file, this.project.areaLink)
				.then(() => {
					new Notice(`Kaynağa indirgendi: ${this.project.basename}`);
					this.close();
					this.onClosed?.();
				})
				.catch((error: unknown) => {
					disableAll(false);
					const msg = error instanceof Error ? error.message : String(error);
					new Notice(`İşlem başarısız: ${msg}`);
				});
		});

		dropBtn.addEventListener('click', () => {
			void run('dropped');
		});
		doneBtn.addEventListener('click', () => {
			void run('done');
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private getRescueableFiles(): TFile[] {
		if (!isFolderNote(this.project)) return [];
		const folder = this.app.vault.getAbstractFileByPath(this.project.parent);
		if (!(folder instanceof TFolder)) return [];
		const out: TFile[] = [];
		const collect = (dir: TFolder): void => {
			for (const child of dir.children) {
				if (child instanceof TFile) {
					if (child.path !== this.project.path) out.push(child);
				} else if (child instanceof TFolder) {
					collect(child);
				}
			}
		};
		collect(folder);
		return out.sort((a, b) => a.basename.localeCompare(b.basename));
	}
}

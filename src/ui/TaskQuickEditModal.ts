import { App, Modal, Notice, TFile } from 'obsidian';
import { allAreaNames, isOpenTask } from '../data/selectors';
import type ParaCommandPlugin from '../main';
import type { Priority, RecurrenceRule, TaskItem } from '../types';
import { addDays, todayISO } from '../utils/dates';
import { RECURRENCE_OPTIONS } from '../utils/recurrence';

/**
 * Compact quick-edit modal for task planning metadata (U2):
 * `time`, `estimate`, `priority`, `scheduled`, and `due`.
 */
export class TaskQuickEditModal extends Modal {
	constructor(
		app: App,
		private readonly plugin: ParaCommandPlugin,
		private readonly task: TaskItem,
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
			text: this.task.basename,
		});
		contentEl.createEl('p', {
			cls: 'para-modal-desc',
			text: 'Dosyayı açmadan planlama, saat, süre ve öncelik alanlarını güncelle.',
		});

		const today = todayISO();
		const tomorrow = addDays(today, 1);

		// Scheduled date with quick buttons
		const schedField = contentEl.createDiv({ cls: 'para-field' });
		schedField.createEl('label', { cls: 'para-label', text: 'Plan tarihi' });
		const schedRow = schedField.createDiv({ cls: 'para-modal-inline-row' });
		const schedInput = schedRow.createEl('input', {
			cls: 'para-input',
			attr: { type: 'date', value: this.task.scheduled ?? '' },
		});
		const btnToday = schedRow.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Bugün',
			attr: { type: 'button' },
		});
		btnToday.addEventListener('click', () => {
			schedInput.value = today;
		});
		const btnTmr = schedRow.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Yarın',
			attr: { type: 'button' },
		});
		btnTmr.addEventListener('click', () => {
			schedInput.value = tomorrow;
		});
		const btnClear = schedRow.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Temizle',
			attr: { type: 'button' },
		});
		btnClear.addEventListener('click', () => {
			schedInput.value = '';
		});

		// Time + quick presets
		const timeField = contentEl.createDiv({ cls: 'para-field' });
		timeField.createEl('label', { cls: 'para-label', text: 'Saat' });
		const timeRow = timeField.createDiv({ cls: 'para-modal-inline-row' });
		const timeInput = timeRow.createEl('input', {
			cls: 'para-input',
			attr: { type: 'time', value: this.task.time ?? '' },
		});
		for (const slot of ['09:00', '11:00', '14:00', '16:00', '19:00']) {
			const b = timeRow.createEl('button', {
				cls: 'para-btn para-btn-sm para-btn-ghost',
				text: slot,
				attr: { type: 'button' },
			});
			b.addEventListener('click', () => {
				timeInput.value = slot;
			});
		}

		// Estimate + quick presets
		const estField = contentEl.createDiv({ cls: 'para-field' });
		estField.createEl('label', { cls: 'para-label', text: 'Tahmini süre (dakika)' });
		const estRow = estField.createDiv({ cls: 'para-modal-inline-row' });
		const estInput = estRow.createEl('input', {
			cls: 'para-input',
			attr: {
				type: 'number',
				min: '5',
				max: '480',
				step: '5',
				placeholder: '25',
				value: this.task.estimate !== undefined ? String(this.task.estimate) : '',
			},
		});
		for (const mins of [15, 25, 45, 50, 90]) {
			const b = estRow.createEl('button', {
				cls: 'para-btn para-btn-sm para-btn-ghost',
				text: `${mins}d`,
				attr: { type: 'button' },
			});
			b.addEventListener('click', () => {
				estInput.value = String(mins);
			});
		}

		// Priority selector
		let selectedPriority: Priority | null = this.task.priority ?? null;
		const prioField = contentEl.createDiv({ cls: 'para-field' });
		prioField.createEl('label', { cls: 'para-label', text: 'Öncelik' });
		const prioBar = prioField.createDiv({ cls: 'para-preset-bar' });
		const prioBtns: Array<{ value: Priority | null; btn: HTMLButtonElement }> = [];
		const prioDefs: Array<{ value: Priority | null; label: string }> = [
			{ value: 1, label: 'P1 · Yüksek' },
			{ value: 2, label: 'P2 · Normal' },
			{ value: 3, label: 'P3 · Düşük' },
			{ value: null, label: 'Belirsiz' },
		];
		const syncPrio = (): void => {
			for (const p of prioBtns) {
				p.btn.toggleClass('para-preset-pill-active', p.value === selectedPriority);
			}
		};
		for (const def of prioDefs) {
			const b = prioBar.createEl('button', {
				cls: 'para-preset-pill',
				text: def.label,
				attr: { type: 'button' },
			});
			b.addEventListener('click', () => {
				selectedPriority = def.value;
				syncPrio();
			});
			prioBtns.push({ value: def.value, btn: b });
		}
		syncPrio();

		// Area selector (for standalone / non-project tasks)
		const areaField = contentEl.createDiv({ cls: 'para-field' });
		areaField.createEl('label', { cls: 'para-label', text: 'Alan (opsiyonel)' });
		const areaSelect = areaField.createEl('select', {
			cls: 'para-select-mini para-input',
			attr: { 'aria-label': 'Görev alanı' },
		});
		areaSelect.createEl('option', { value: '', text: 'Alan yok (bağımsız / proje)' });
		const knownAreas = allAreaNames(this.plugin.index.snapshot());
		const currentArea = this.task.areaLink?.trim() ?? '';
		if (currentArea && !knownAreas.some((a) => a.toLowerCase() === currentArea.toLowerCase())) {
			knownAreas.unshift(currentArea);
		}
		for (const areaName of knownAreas) {
			const opt = areaSelect.createEl('option', {
				value: areaName,
				text: areaName,
			});
			if (areaName.toLowerCase() === currentArea.toLowerCase()) {
				opt.selected = true;
			}
		}

		// Repeat selector (recurring tasks)
		const repeatField = contentEl.createDiv({ cls: 'para-field' });
		repeatField.createEl('label', { cls: 'para-label', text: 'Tekrar (opsiyonel)' });
		const repeatSelect = repeatField.createEl('select', {
			cls: 'para-select-mini para-input',
			attr: { 'aria-label': 'Tekrar sıklığı' },
		});
		repeatSelect.createEl('option', { value: '', text: 'Tekrarlama yok' });
		for (const opt of RECURRENCE_OPTIONS) {
			const el = repeatSelect.createEl('option', {
				value: opt.value,
				text: opt.label,
			});
			if (this.task.repeat === opt.value) {
				el.selected = true;
			}
		}

		// Parent task selector (subtasks / dependencies)
		const parentField = contentEl.createDiv({ cls: 'para-field' });
		parentField.createEl('label', { cls: 'para-label', text: 'Üst görev (opsiyonel)' });
		const parentSelect = parentField.createEl('select', {
			cls: 'para-select-mini para-input',
			attr: { 'aria-label': 'Üst görev seç' },
		});
		parentSelect.createEl('option', { value: '', text: 'Üst görev yok' });
		const candidateParents = this.plugin.index
			.snapshot()
			.tasks.filter((t) => t.path !== this.task.path && isOpenTask(t))
			.sort((a, b) => a.basename.localeCompare(b.basename));
		const currentParent = this.task.parentLink?.trim() ?? '';
		for (const cand of candidateParents) {
			const el = parentSelect.createEl('option', {
				value: cand.basename,
				text: cand.basename,
			});
			if (cand.basename.toLowerCase() === currentParent.toLowerCase()) {
				el.selected = true;
			}
		}

		// Due date
		const dueField = contentEl.createDiv({ cls: 'para-field' });
		dueField.createEl('label', { cls: 'para-label', text: 'Son tarih (due)' });
		const dueInput = dueField.createEl('input', {
			cls: 'para-input',
			attr: { type: 'date', value: this.task.due ?? '' },
		});

		// Footer actions
		const actions = contentEl.createDiv({ cls: 'para-modal-actions' });
		const cancelBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-ghost',
			text: 'Vazgeç',
			attr: { type: 'button' },
		});
		cancelBtn.addEventListener('click', () => this.close());

		const saveBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-primary',
			text: 'Kaydet',
			attr: { type: 'button' },
		});

		const save = async (): Promise<void> => {
			const file = this.app.vault.getAbstractFileByPath(this.task.path);
			if (!(file instanceof TFile)) {
				new Notice('Görev dosyası bulunamadı.');
				return;
			}
			const rawEst = estInput.value.trim();
			const estimate =
				rawEst && /^\d+$/.test(rawEst) && Number(rawEst) > 0
					? Math.min(720, Number(rawEst))
					: null;
			saveBtn.disabled = true;
			try {
				const rawRepeat = repeatSelect.value.trim();
				const repeat: RecurrenceRule | null =
					rawRepeat === 'daily' ||
					rawRepeat === 'weekdays' ||
					rawRepeat === 'weekly' ||
					rawRepeat === 'biweekly' ||
					rawRepeat === 'monthly'
						? rawRepeat
						: null;
				await this.plugin.actions.updateTaskMeta(file, {
					scheduled: schedInput.value.trim() || null,
					time: timeInput.value.trim() || null,
					estimate,
					priority: selectedPriority,
					due: dueInput.value.trim() || null,
					area: areaSelect.value.trim() || null,
					parent: parentSelect.value.trim() || null,
					repeat,
				});
				this.close();
			} catch (error) {
				saveBtn.disabled = false;
				const msg = error instanceof Error ? error.message : String(error);
				new Notice(`Güncellenemedi: ${msg}`);
			}
		};

		saveBtn.addEventListener('click', () => {
			void save();
		});
		contentEl.addEventListener('keydown', (evt) => {
			if (evt.key === 'Enter' && (evt.metaKey || evt.ctrlKey)) {
				evt.preventDefault();
				void save();
			}
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

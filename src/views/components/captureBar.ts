import { Notice, setIcon, TFile } from 'obsidian';
import type ParaCommandPlugin from '../../main';
import { ProjectPickerModal } from '../../ui/ProjectPickerModal';
import { formatMinutes } from '../../utils/format';
import { parseQuickTaskInput } from '../../utils/quickParse';

export interface CaptureBarOptions {
	placeholder?: string;
	buttonLabel?: string;
	/** Enables dual-mode Inbox / Task toggle (used on `BUGÜN.`, U3). */
	allowTaskMode?: boolean;
	/** Target date (`YYYY-MM-DD`) when creating a task in Task mode. */
	defaultScheduledDay?: string;
}

/**
 * Dual-mode quick capture bar (U3):
 * - **Not** mode: captures a raw `para: inbox` note.
 * - **Görev** mode (toggleable via pill or `Tab`): creates a `type: task`
 *   scheduled for `defaultScheduledDay`, with optional project picker and
 *   live parsing of `45dk`, `14:30`, `!1` / `p1` tokens.
 */
export function renderCaptureBar(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	options: CaptureBarOptions = {},
): HTMLInputElement {
	let mode: 'inbox' | 'task' = 'inbox';
	let selectedProjectPath: string | null = null;
	let selectedProjectName: string | null = null;

	const wrap = parent.createDiv({ cls: 'para-capture-wrap' });
	const bar = wrap.createDiv({ cls: 'para-capture-bar' });

	// Optional mode switcher (Not / Görev)
	let modeNotBtn: HTMLButtonElement | null = null;
	let modeTaskBtn: HTMLButtonElement | null = null;
	let projectBtn: HTMLButtonElement | null = null;

	if (options.allowTaskMode) {
		const switcher = bar.createDiv({
			cls: 'para-capture-modes',
			attr: { role: 'group', 'aria-label': 'Yakalama modu' },
		});
		modeNotBtn = switcher.createEl('button', {
			cls: 'para-capture-mode para-capture-mode-active',
			text: 'Not',
			attr: { type: 'button', title: "Inbox'a not olarak ekle" },
		});
		modeTaskBtn = switcher.createEl('button', {
			cls: 'para-capture-mode',
			text: 'Görev',
			attr: { type: 'button', title: 'Doğrudan görev olarak ekle' },
		});
	} else {
		const leadIcon = bar.createSpan({
			cls: 'para-capture-icon',
			attr: { 'aria-hidden': 'true' },
		});
		setIcon(leadIcon, 'inbox');
	}

	const input = bar.createEl('input', {
		cls: 'para-capture-input',
		attr: {
			type: 'text',
			placeholder:
				options.placeholder ?? "Bir düşünce yakala ve Inbox'a gönder…",
			'aria-label': 'Hızlı yakalama',
		},
	});

	if (options.allowTaskMode) {
		projectBtn = bar.createEl('button', {
			cls: 'para-capture-proj-btn is-hidden',
			attr: { type: 'button', title: 'Görev projesi seç' },
		});
		const pIcon = projectBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(pIcon, 'folder');
		const pLabel = projectBtn.createSpan({ text: 'Projesiz' });
		projectBtn.addEventListener('click', () => {
			new ProjectPickerModal(plugin.app, plugin, (proj) => {
				selectedProjectPath = proj?.path ?? null;
				selectedProjectName = proj?.basename ?? null;
				pLabel.setText(selectedProjectName ?? 'Projesiz');
				input.focus();
			}).open();
		});
	}

	const btn = bar.createEl('button', {
		cls: 'para-btn para-btn-sm para-btn-primary para-capture-btn',
		attr: { type: 'button' },
	});
	const icon = btn.createSpan({ cls: 'para-btn-icon' });
	setIcon(icon, 'plus');
	const btnLabel = btn.createSpan({ text: options.buttonLabel ?? 'Yakala' });

	// Live preview chips for Task mode tokens
	const previewRow = wrap.createDiv({ cls: 'para-capture-preview is-hidden' });

	const renderPreview = (): void => {
		previewRow.empty();
		if (mode !== 'task') {
			previewRow.addClass('is-hidden');
			return;
		}
		const val = input.value.trim();
		if (!val) {
			previewRow.addClass('is-hidden');
			return;
		}
		const parsed = parseQuickTaskInput(val);
		const hasTokens =
			parsed.estimate !== undefined ||
			parsed.time !== undefined ||
			parsed.priority !== undefined;
		if (!hasTokens && !options.defaultScheduledDay) {
			previewRow.addClass('is-hidden');
			return;
		}
		previewRow.removeClass('is-hidden');
		if (options.defaultScheduledDay) {
			previewRow.createSpan({
				cls: 'para-chip',
				text: `Plan: ${options.defaultScheduledDay}`,
			});
		}
		if (parsed.time) {
			previewRow.createSpan({ cls: 'para-chip para-chip-ok', text: parsed.time });
		}
		if (parsed.estimate !== undefined) {
			previewRow.createSpan({
				cls: 'para-chip para-chip-ok',
				text: formatMinutes(parsed.estimate),
			});
		}
		if (parsed.priority !== undefined) {
			previewRow.createSpan({
				cls:
					parsed.priority === 1
						? 'para-chip para-chip-warn'
						: 'para-chip',
				text: `P${parsed.priority}`,
			});
		}
		if (!hasTokens) {
			previewRow.createSpan({
				cls: 'para-meta-text',
				text: 'İpucu: "45dk 14:30 !1" gibi kısayollar ekleyebilirsin',
			});
		}
	};

	const setMode = (next: 'inbox' | 'task'): void => {
		mode = next;
		modeNotBtn?.toggleClass('para-capture-mode-active', next === 'inbox');
		modeTaskBtn?.toggleClass('para-capture-mode-active', next === 'task');
		projectBtn?.toggleClass('is-hidden', next !== 'task');
		if (next === 'inbox') {
			input.setAttr(
				'placeholder',
				options.placeholder ?? "Bir düşünce yakala ve Inbox'a gönder…",
			);
			btnLabel.setText(options.buttonLabel ?? 'Yakala');
		} else {
			input.setAttr(
				'placeholder',
				'Görev ekle (ör. Sunumu hazırla 45dk 14:30 !1)…',
			);
			btnLabel.setText('Görev ekle');
		}
		renderPreview();
		input.focus();
	};

	modeNotBtn?.addEventListener('click', () => setMode('inbox'));
	modeTaskBtn?.addEventListener('click', () => setMode('task'));
	input.addEventListener('input', renderPreview);

	bar.addEventListener('click', (evt) => {
		if (evt.target === bar) input.focus();
	});

	const submit = async (): Promise<void> => {
		const text = input.value.trim();
		if (!text) {
			input.focus();
			return;
		}
		btn.disabled = true;
		input.disabled = true;
		try {
			if (mode === 'task') {
				const parsed = parseQuickTaskInput(text);
				const projFile = selectedProjectPath
					? plugin.app.vault.getAbstractFileByPath(selectedProjectPath)
					: null;
				const file = await plugin.actions.createTask(parsed.title, {
					project: projFile instanceof TFile ? projFile : null,
					scheduled: options.defaultScheduledDay,
					time: parsed.time,
					estimate: parsed.estimate,
					priority: parsed.priority,
				});
				input.value = '';
				renderPreview();
				new Notice(
					selectedProjectName
						? `Görev eklendi → ${selectedProjectName}: ${file.basename}`
						: `Görev eklendi: ${file.basename}`,
				);
			} else {
				const file = await plugin.actions.capture(text);
				input.value = '';
				new Notice(`Inbox'a kaydedildi: ${file.basename}`);
			}
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Kaydedilemedi: ${msg}`);
		} finally {
			btn.disabled = false;
			input.disabled = false;
			input.focus();
		}
	};

	btn.addEventListener('click', () => {
		void submit();
	});

	input.addEventListener('keydown', (evt: KeyboardEvent) => {
		if (evt.key === 'Tab' && options.allowTaskMode && !evt.shiftKey) {
			evt.preventDefault();
			setMode(mode === 'inbox' ? 'task' : 'inbox');
			return;
		}
		if (evt.key === 'Enter' && !evt.isComposing) {
			evt.preventDefault();
			void submit();
		}
	});

	return input;
}

import { App, Notice, TFile } from 'obsidian';

/**
 * Unified vault file opener supporting Obsidian conventions:
 * - Normal click -> new tab (or reveal existing tab)
 * - Ctrl/Cmd + Click -> new tab
 * - Ctrl/Cmd + Alt + Click -> vertical split pane
 * - Middle click (`auxclick`) -> new tab
 */
export async function openVaultFile(
	app: App,
	path: string,
	evt?: MouseEvent | KeyboardEvent,
	mode: 'tab' | 'split' = 'tab',
): Promise<void> {
	const file = app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile)) {
		new Notice('Dosya bulunamadı.');
		return;
	}
	const useSplit =
		mode === 'split' ||
		Boolean(evt && (evt.metaKey || evt.ctrlKey) && evt.altKey);
	const leaf = app.workspace.getLeaf(useSplit ? 'split' : 'tab');
	await leaf.openFile(file);
}

/** Attaches standard click + middle-click (`auxclick`) open handlers to an element. */
export function bindOpenFileHandlers(
	el: HTMLElement,
	app: App,
	path: string,
): void {
	el.addEventListener('click', (evt) => {
		void openVaultFile(app, path, evt);
	});
	el.addEventListener('auxclick', (evt) => {
		if (evt.button === 1) {
			evt.preventDefault();
			void openVaultFile(app, path, evt, 'tab');
		}
	});
}

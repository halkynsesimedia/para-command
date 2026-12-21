import { Notice, TFile } from 'obsidian';
import { inboxNotes, unassignedTasks, type ParaSnapshot } from '../data/selectors';
import type ParaCommandPlugin from '../main';
import { AreaPickerModal } from '../ui/AreaPickerModal';
import { ProjectPickerModal } from '../ui/ProjectPickerModal';
import { DASHBOARD_NAV } from './navigation';

/** Returns true when keyboard events belong to a form control or editor. */
export function isTypingTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	const tag = target.tagName;
	return (
		tag === 'INPUT' ||
		tag === 'TEXTAREA' ||
		tag === 'SELECT' ||
		target.isContentEditable
	);
}

export interface InboxKeyboardContext {
	getSelectedIndex: () => number;
	setSelectedIndex: (index: number) => void;
}

/**
 * Handles scoped keyboard shortcuts for the dashboard:
 * - `1`–`5`: switch tabs
 * - `Escape`: close overlay or exit project detail
 * - `Space`: start / pause timer when on the timer tab
 * - `j`/`k`/`ArrowDown`/`ArrowUp`: move selection in Inbox
 * - `t`/`p`/`r`/`a`: triage selected Inbox item (task / project / resource / archive)
 */
export function handleDashboardKeydown(
	evt: KeyboardEvent,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	inboxCtx: InboxKeyboardContext,
): boolean {
	if (evt.metaKey || evt.ctrlKey || evt.altKey) return false;
	if (isTypingTarget(evt.target)) return false;

	const key = evt.key.toLowerCase();

	// Escape backs out of overlay or project detail
	if (evt.key === 'Escape') {
		if (plugin.getOverlay() !== null) {
			plugin.openOverlay(null);
			return true;
		}
		if (plugin.getSelectedProjectPath() !== null) {
			plugin.openProjectDetail(null);
			return true;
		}
		if (plugin.getSelectedAreaKey() !== null) {
			plugin.openAreaDetail(null);
			return true;
		}
		return false;
	}

	// 1–5 switches tabs
	const tabMatch = DASHBOARD_NAV.find((item) => item.shortcut === evt.key);
	if (tabMatch) {
		plugin.setActiveTab(tabMatch.id);
		return true;
	}

	const activeTab = plugin.getActiveTab();

	// Space toggles Pomodoro when on the Timer stage
	if (evt.key === ' ' && activeTab === 'timer' && plugin.getOverlay() === null) {
		plugin.timer.togglePause();
		return true;
	}

	// Inbox triage shortcuts
	if (activeTab === 'inbox' && plugin.getOverlay() === null) {
		return handleInboxKey(key, plugin, snap, inboxCtx);
	}

	return false;
}

function handleInboxKey(
	key: string,
	plugin: ParaCommandPlugin,
	snap: ParaSnapshot,
	ctx: InboxKeyboardContext,
): boolean {
	const notes = inboxNotes(snap);
	const loose = unassignedTasks(snap);
	const total = notes.length + loose.length;
	if (total === 0) return false;

	const idx = Math.max(0, Math.min(total - 1, ctx.getSelectedIndex()));

	if (key === 'j' || key === 'arrowdown') {
		ctx.setSelectedIndex(Math.min(total - 1, idx + 1));
		return true;
	}
	if (key === 'k' || key === 'arrowup') {
		ctx.setSelectedIndex(Math.max(0, idx - 1));
		return true;
	}

	// Notes occupy [0..notes.length-1], unassigned tasks follow
	if (idx < notes.length) {
		const note = notes[idx];
		if (!note) return false;
		const file = plugin.app.vault.getAbstractFileByPath(note.path);
		if (!(file instanceof TFile)) return false;

		if (key === 't') {
			new ProjectPickerModal(plugin.app, plugin, async (project) => {
				await plugin.actions.convertToTask(file, project);
				new Notice(
					project
						? `Göreve çevrildi → ${project.basename}`
						: 'Projesiz göreve çevrildi',
				);
			}).open();
			return true;
		}
		if (key === 'p') {
			void plugin.actions.convertToProject(file).then(() => {
				new Notice(`Proje oluşturuldu: ${note.basename}`);
			});
			return true;
		}
		if (key === 'l') {
			new AreaPickerModal(
				plugin.app,
				plugin,
				async (areaName) => {
					if (!areaName) return;
					await plugin.actions.fileToAreaAsResource(file, areaName);
					new Notice(`Alana bağlandı → ${areaName}`);
				},
				false,
			).open();
			return true;
		}
		if (key === 'r') {
			void plugin.actions.setPara(file, 'resource').then(() => {
				new Notice(`Kaynaklara taşındı: ${note.basename}`);
			});
			return true;
		}
		if (key === 'a') {
			void plugin.actions.setPara(file, 'archive').then(() => {
				new Notice(`Arşivlendi: ${note.basename}`);
			});
			return true;
		}
	} else {
		const task = loose[idx - notes.length];
		if (!task) return false;
		const file = plugin.app.vault.getAbstractFileByPath(task.path);
		if (!(file instanceof TFile)) return false;

		if (key === 't' || key === 'p') {
			new ProjectPickerModal(
				plugin.app,
				plugin,
				async (project) => {
					if (!project) return;
					await plugin.actions.assignTaskProject(file, project);
					new Notice(`Projeye bağlandı → ${project.basename}`);
				},
				false,
			).open();
			return true;
		}
		if (key === 'a') {
			void plugin.actions.setTaskStatus(file, 'dropped').then(() => {
				new Notice(`Bırakıldı: ${task.basename}`);
			});
			return true;
		}
	}

	return false;
}

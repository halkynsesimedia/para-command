import { Menu, Notice, TFile } from 'obsidian';
import type ParaCommandPlugin from '../main';
import type { Priority, TaskItem } from '../types';
import { addDays, todayISO } from '../utils/dates';
import { openVaultFile } from '../utils/openFile';
import { ProjectPickerModal } from './ProjectPickerModal';
import { TaskQuickEditModal } from './TaskQuickEditModal';

/**
 * Native Obsidian context menu for any task row or Planner block (U2).
 */
export function showTaskContextMenu(
	evt: MouseEvent,
	plugin: ParaCommandPlugin,
	task: TaskItem,
): void {
	evt.preventDefault();
	evt.stopPropagation();

	const today = todayISO();
	const tomorrow = addDays(today, 1);
	const nextWeek = addDays(today, 7);
	const getFile = (): TFile | null => {
		const f = plugin.app.vault.getAbstractFileByPath(task.path);
		if (f instanceof TFile) return f;
		new Notice('Görev dosyası bulunamadı.');
		return null;
	};

	const menu = new Menu();

	menu.addItem((item) =>
		item
			.setTitle('Odaklan')
			.setIcon('play')
			.onClick(() => plugin.focusTask(task.path)),
	);

	menu.addItem((item) =>
		item
			.setTitle('Detayları düzenle')
			.setIcon('sliders-horizontal')
			.onClick(() => new TaskQuickEditModal(plugin.app, plugin, task).open()),
	);

	menu.addSeparator();

	// Quick scheduling
	menu.addItem((item) =>
		item
			.setTitle('Bugüne planla')
			.setIcon('calendar')
			.setChecked(task.scheduled === today)
			.onClick(() => {
				const f = getFile();
				if (f) void plugin.actions.scheduleTask(f, today);
			}),
	);
	menu.addItem((item) =>
		item
			.setTitle('Yarına ertele')
			.setIcon('calendar-arrow-up')
			.setChecked(task.scheduled === tomorrow)
			.onClick(() => {
				const f = getFile();
				if (f) void plugin.actions.scheduleTask(f, tomorrow);
			}),
	);
	menu.addItem((item) =>
		item
			.setTitle('Haftaya al (+7 gün)')
			.setIcon('calendar-range')
			.onClick(() => {
				const f = getFile();
				if (f) void plugin.actions.scheduleTask(f, nextWeek);
			}),
	);
	if (task.scheduled) {
		menu.addItem((item) =>
			item
				.setTitle('Planlamayı kaldır')
				.setIcon('calendar-x')
				.onClick(() => {
					const f = getFile();
					if (f) void plugin.actions.scheduleTask(f, null);
				}),
		);
	}

	menu.addSeparator();

	// Quick time presets
	for (const slot of ['09:00', '13:00', '16:00', '19:00']) {
		menu.addItem((item) =>
			item
				.setTitle(`Saat: ${slot}`)
				.setIcon('clock')
				.setChecked(task.time === slot)
				.onClick(() => {
					const f = getFile();
					if (f) void plugin.actions.updateTaskMeta(f, { time: slot });
				}),
		);
	}
	if (task.time) {
		menu.addItem((item) =>
			item
				.setTitle('Saati kaldır')
				.setIcon('x')
				.onClick(() => {
					const f = getFile();
					if (f) void plugin.actions.updateTaskMeta(f, { time: null });
				}),
		);
	}

	menu.addSeparator();

	// Quick durations
	for (const mins of [15, 25, 50, 90]) {
		menu.addItem((item) =>
			item
				.setTitle(`Süre: ${mins} dk`)
				.setIcon('timer')
				.setChecked(task.estimate === mins)
				.onClick(() => {
					const f = getFile();
					if (f) void plugin.actions.updateTaskMeta(f, { estimate: mins });
				}),
		);
	}

	menu.addSeparator();

	// Priority
	const prios: Array<{ value: Priority; label: string }> = [
		{ value: 1, label: 'Öncelik: P1 (Yüksek)' },
		{ value: 2, label: 'Öncelik: P2 (Normal)' },
		{ value: 3, label: 'Öncelik: P3 (Düşük)' },
	];
	for (const p of prios) {
		menu.addItem((item) =>
			item
				.setTitle(p.label)
				.setIcon('flag')
				.setChecked(task.priority === p.value)
				.onClick(() => {
					const f = getFile();
					if (f) void plugin.actions.updateTaskMeta(f, { priority: p.value });
				}),
		);
	}

	menu.addSeparator();

	menu.addItem((item) =>
		item
			.setTitle('Projeyi değiştir…')
			.setIcon('folder-input')
			.onClick(() => {
				const f = getFile();
				if (!f) return;
				new ProjectPickerModal(plugin.app, plugin, async (project) => {
					await plugin.actions.assignTaskProject(f, project);
					new Notice(
						project
							? `Projeye taşındı → ${project.basename}`
							: 'Projesiz göreve çevrildi',
					);
				}).open();
			}),
	);

	menu.addItem((item) =>
		item
			.setTitle('Notu yeni sekmede aç')
			.setIcon('file-text')
			.onClick(() => void openVaultFile(plugin.app, task.path, undefined, 'tab')),
	);
	menu.addItem((item) =>
		item
			.setTitle('Notu yan bölmede aç')
			.setIcon('columns-2')
			.onClick(() => void openVaultFile(plugin.app, task.path, undefined, 'split')),
	);

	menu.addSeparator();

	menu.addItem((item) =>
		item
			.setTitle(task.status === 'done' ? 'Yeniden aç' : 'Tamamla')
			.setIcon('check')
			.onClick(() => {
				const f = getFile();
				if (f) {
					void plugin.actions.setTaskStatus(
						f,
						task.status === 'done' ? 'todo' : 'done',
					);
				}
			}),
	);

	menu.addItem((item) =>
		item
			.setTitle('Bırak')
			.setIcon('trash-2')
			.onClick(() => {
				const f = getFile();
				if (f) void plugin.actions.setTaskStatus(f, 'dropped');
			}),
	);

	menu.showAtMouseEvent(evt);
}

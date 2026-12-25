import { App, normalizePath, TAbstractFile, TFile, TFolder } from 'obsidian';
import type { ParaSettings } from '../settings/settings';
import type {
	ContainerStatus,
	DistillStage,
	ParaKind,
	PlacementFix,
	Priority,
	RecurrenceRule,
	TaskStatus,
} from '../types';
import { addDays, daysBetween, todayISO } from '../utils/dates';
import { nextOccurrenceISO, RECURRENCE_LABELS } from '../utils/recurrence';
import {
	isFolderNote,
	joinPath,
	lastSegment,
	parentOf,
	rootFolderFor,
	taskFolderFor,
	unassignedTaskFolder,
} from './paths';
import { normalizeToken } from './schema';
import { cloneFrontmatter, type UndoEntry } from './undo';

type Frontmatter = Record<string, unknown>;
type Patch = Record<string, unknown>;

export interface NewTaskOptions {
	project?: TFile | null;
	scheduled?: string;
	time?: string;
	estimate?: number;
	priority?: Priority;
	body?: string;
}

export interface TaskMetaPatch {
	time?: string | null;
	estimate?: number | null;
	priority?: Priority | null;
	due?: string | null;
	scheduled?: string | null;
	area?: string | null;
	parent?: string | null;
	repeat?: RecurrenceRule | null;
}

export interface NewProjectOptions {
	area?: string;
	due?: string;
	outcome?: string;
	body?: string;
}

/**
 * All writes the plugin makes. After a file exists, only its frontmatter
 * is changed (via `processFrontMatter`), never its body. Files are moved
 * into their PARA folder as part of each action.
 */
export class ParaActions {
	constructor(
		private readonly app: App,
		private readonly getSettings: () => ParaSettings,
		private readonly onUndoRecord?: (
			entry: Omit<UndoEntry, 'id' | 'createdAt'>,
		) => void,
	) {}

	private get folders() {
		return this.getSettings().folders;
	}

	// -----------------------------------------------------------------------
	// Capture and creation

	/** Creates an inbox note from free text. The first line becomes the title. */
	async capture(text: string): Promise<TFile> {
		const { title, body } = splitTitle(text);
		return this.createNote(this.folders.inbox, title, body, {
			para: 'inbox',
			created: todayISO(),
		});
	}

	async createProject(name: string, options: NewProjectOptions = {}): Promise<TFile> {
		const title = sanitizeName(name) || 'Yeni proje';
		const folder = await this.uniqueFolder(joinPath(this.folders.projects, title));
		return this.createNote(folder, lastSegment(folder), options.body ?? '', {
			para: 'project',
			status: 'active',
			area: options.area ? `[[${options.area}]]` : undefined,
			due: options.due,
			outcome: options.outcome,
			created: todayISO(),
		});
	}

	async createTask(title: string, options: NewTaskOptions = {}): Promise<TFile> {
		const project = options.project ?? null;
		const folder = project
			? taskFolderFor(await this.ensureProjectFolder(project), this.folders)
			: unassignedTaskFolder(this.folders);
		const name = sanitizeName(title) || 'Yeni görev';
		const path = await this.uniqueFilePath(folder, name);
		return this.createNote(folder, lastSegment(path).replace(/\.md$/, ''), options.body ?? '', {
			type: 'task',
			project: project ? this.linkTo(project, path) : undefined,
			status: 'todo',
			scheduled: options.scheduled,
			time: options.time,
			estimate: options.estimate,
			priority: options.priority,
			created: todayISO(),
		});
	}

	// -----------------------------------------------------------------------
	// Inbox triage

	/** Turns an inbox note into a task of `project` (or an unassigned task). */
	async convertToTask(file: TFile, project: TFile | null): Promise<void> {
		const prevPath = file.path;
		const prevFm = this.snapshotFrontmatter(file);
		const folder = project
			? taskFolderFor(await this.ensureProjectFolder(project), this.folders)
			: unassignedTaskFolder(this.folders);
		await this.moveFile(file, joinPath(folder, file.name));
		await this.patch(file, {
			para: undefined,
			type: 'task',
			status: 'todo',
			project: project ? this.linkTo(project, file.path) : undefined,
		});
		this.recordUndo({
			label: project ? `Göreve çevrildi → ${project.basename}` : 'Projesiz göreve çevrildi',
			previousPath: prevPath,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: prevPath,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Links an existing task to a project without resetting its status or timer data. */
	async assignTaskProject(file: TFile, project: TFile | null): Promise<void> {
		const prevPath = file.path;
		const prevFm = this.snapshotFrontmatter(file);
		const folder = project
			? taskFolderFor(await this.ensureProjectFolder(project), this.folders)
			: unassignedTaskFolder(this.folders);
		await this.moveFile(file, joinPath(folder, file.name));
		await this.patch(file, {
			project: project ? this.linkTo(project, file.path) : undefined,
		});
		this.recordUndo({
			label: project ? `Projeye bağlandı → ${project.basename}` : 'Proje bağı kaldırıldı',
			previousPath: prevPath,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: prevPath,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Turns an inbox note into an active project in its own folder. */
	async convertToProject(file: TFile): Promise<void> {
		const prevPath = file.path;
		const prevFm = this.snapshotFrontmatter(file);
		const folder = await this.uniqueFolder(joinPath(this.folders.projects, file.basename));
		await this.moveFile(file, joinPath(folder, `${lastSegment(folder)}.md`));
		await this.patch(file, { type: undefined, para: 'project', status: 'active' });
		this.recordUndo({
			label: `Proje yapıldı: ${file.basename}`,
			previousPath: prevPath,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: prevPath,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Creates an area or resource container note in its PARA folder. */
	async createContainer(
		para: 'area' | 'resource',
		name: string,
		area?: string,
		distill?: DistillStage,
	): Promise<TFile> {
		const title = sanitizeName(name) || (para === 'area' ? 'Yeni alan' : 'Yeni kaynak');
		return this.createNote(rootFolderFor(para, this.folders), title, '', {
			para,
			status: 'active',
			area: para === 'resource' && area ? `[[${area}]]` : undefined,
			distill: para === 'resource' && distill ? distill : undefined,
			created: todayISO(),
		});
	}

	/** Sets or clears the `area` link on a project or resource note. */
	async setContainerArea(file: TFile, areaName: string | null): Promise<void> {
		const prevFm = this.snapshotFrontmatter(file);
		const cleaned = areaName?.trim();
		await this.patch(file, {
			area: cleaned ? `[[${cleaned}]]` : undefined,
		});
		this.recordUndo({
			label: cleaned ? `Alan bağlandı → ${cleaned}` : 'Alan bağı kaldırıldı',
			previousPath: file.path,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: file.path,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Restores an archived note or project folder back to active PARA. */
	async restoreFromArchive(file: TFile, wasProject = false): Promise<void> {
		const prevFm = this.snapshotFrontmatter(file);
		const notePrevPath = file.path;
		const parent = file.parent;
		const folderNote =
			parent !== null && isFolderNote({ parent: parent.path, basename: file.basename });
		if (wasProject || folderNote) {
			const prevFolderPath = parent && folderNote ? parent.path : file.path;
			await this.patch(file, {
				para: 'project',
				status: 'active',
				archived: undefined,
			});
			if (parent && folderNote) {
				await this.moveFolder(parent, joinPath(this.folders.projects, parent.name));
				this.recordUndo({
					label: `Projeye geri yüklendi: ${file.basename}`,
					previousPath: prevFolderPath,
					currentPath: parent.path,
					isFolder: true,
					notePreviousPath: notePrevPath,
					noteCurrentPath: file.path,
					previousFrontmatter: prevFm,
				});
			} else {
				const folder = await this.uniqueFolder(joinPath(this.folders.projects, file.basename));
				await this.moveFile(file, joinPath(folder, `${lastSegment(folder)}.md`));
				this.recordUndo({
					label: `Projeye geri yüklendi: ${file.basename}`,
					previousPath: notePrevPath,
					currentPath: file.path,
					isFolder: false,
					notePreviousPath: notePrevPath,
					noteCurrentPath: file.path,
					previousFrontmatter: prevFm,
				});
			}
			return;
		}
		await this.patch(file, {
			para: 'inbox',
			status: 'active',
			archived: undefined,
		});
		await this.moveFile(file, joinPath(this.folders.inbox, file.name));
		this.recordUndo({
			label: `Inbox'a geri yüklendi: ${file.basename}`,
			previousPath: notePrevPath,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: notePrevPath,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Re-files a note as inbox, area, resource or archive. */
	async setPara(file: TFile, para: Exclude<ParaKind, 'project'>): Promise<void> {
		const prevPath = file.path;
		const prevFm = this.snapshotFrontmatter(file);
		const patch: Patch = { type: undefined, para };
		if (para === 'archive') {
			patch.status = 'done';
			patch.archived = todayISO();
		}
		await this.patch(file, patch);
		await this.moveFile(file, joinPath(rootFolderFor(para, this.folders), file.name));
		const labels: Record<Exclude<ParaKind, 'project'>, string> = {
			inbox: "Inbox'a taşındı",
			area: 'Alanlara taşındı',
			resource: 'Kaynaklara taşındı',
			archive: 'Arşivlendi',
		};
		this.recordUndo({
			label: `${labels[para]}: ${file.basename}`,
			previousPath: prevPath,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: prevPath,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	// -----------------------------------------------------------------------
	// Projects

	async setProjectStatus(file: TFile, status: Extract<ContainerStatus, 'active' | 'waiting'>): Promise<void> {
		const prevFm = this.snapshotFrontmatter(file);
		await this.patch(file, { status });
		this.recordUndo({
			label: status === 'waiting' ? `Beklemeye alındı: ${file.basename}` : `Aktifleştirildi: ${file.basename}`,
			previousPath: file.path,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: file.path,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Closes a project, optionally rescuing selected files to Resources, and moves the rest to Archive. */
	async closeProject(
		file: TFile,
		status: Extract<ContainerStatus, 'done' | 'dropped'> = 'done',
		options: { rescuePaths?: string[]; areaLink?: string } = {},
	): Promise<number> {
		let rescued = 0;
		const rescueList = options.rescuePaths ?? [];
		for (const path of rescueList) {
			const rFile = this.app.vault.getAbstractFileByPath(path);
			if (!(rFile instanceof TFile) || rFile.path === file.path) continue;
			if (rFile.extension === 'md') {
				await this.patch(rFile, {
					type: undefined,
					project: undefined,
					para: 'resource',
					status: 'active',
					area: options.areaLink ? `[[${options.areaLink}]]` : undefined,
				});
				await this.moveFile(rFile, joinPath(this.folders.resources, rFile.name));
			} else {
				const areaDir = options.areaLink ? sanitizeName(options.areaLink) : '';
				const targetDir = areaDir
					? joinPath(this.folders.resources, areaDir)
					: this.folders.resources;
				await this.moveAttachmentToFolder(
					rFile,
					targetDir,
					`Kaynaklara kurtarıldı: ${rFile.name}`,
				);
			}
			rescued++;
		}

		const notePrevPath = file.path;
		const prevFm = this.snapshotFrontmatter(file);
		await this.patch(file, { status, para: 'archive', archived: todayISO() });
		const archive = this.folders.archive;
		const parent = file.parent;
		if (parent && isFolderNote({ parent: parent.path, basename: file.basename })) {
			const prevFolderPath = parent.path;
			await this.moveFolder(parent, joinPath(archive, parent.name));
			this.recordUndo({
				label:
					status === 'done'
						? `Proje arşivlendi: ${file.basename}`
						: `Proje iptal edilip arşivlendi: ${file.basename}`,
				previousPath: prevFolderPath,
				currentPath: parent.path,
				isFolder: true,
				notePreviousPath: notePrevPath,
				noteCurrentPath: file.path,
				previousFrontmatter: prevFm,
			});
		} else {
			await this.moveFile(file, joinPath(archive, file.name));
			this.recordUndo({
				label:
					status === 'done'
						? `Proje arşivlendi: ${file.basename}`
						: `Proje iptal edilip arşivlendi: ${file.basename}`,
				previousPath: notePrevPath,
				currentPath: file.path,
				isFolder: false,
				notePreviousPath: notePrevPath,
				noteCurrentPath: file.path,
				previousFrontmatter: prevFm,
			});
		}
		return rescued;
	}

	/** Demotes a project note into a `para: resource` reference note in `3 Resources/`. */
	async demoteProjectToResource(file: TFile, areaLink?: string): Promise<void> {
		const prevPath = file.path;
		const prevFm = this.snapshotFrontmatter(file);
		await this.patch(file, {
			type: undefined,
			para: 'resource',
			status: 'active',
			due: undefined,
			area: areaLink ? `[[${areaLink}]]` : prevFm.area,
		});
		await this.moveFile(file, joinPath(this.folders.resources, file.name));
		this.recordUndo({
			label: `Kaynağa indirgendi: ${file.basename}`,
			previousPath: prevPath,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: prevPath,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Moves a note into `3 Resources/` linked directly to an Area. */
	async fileToAreaAsResource(file: TFile, areaName: string): Promise<void> {
		const prevPath = file.path;
		const prevFm = this.snapshotFrontmatter(file);
		await this.patch(file, {
			type: undefined,
			para: 'resource',
			status: 'active',
			area: `[[${areaName}]]`,
		});
		await this.moveFile(file, joinPath(this.folders.resources, file.name));
		this.recordUndo({
			label: `Alana kaynak yapıldı → ${areaName}`,
			previousPath: prevPath,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: prevPath,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Sets or clears a Resource note's CODE distill stage (with Undo). */
	async setResourceDistill(file: TFile, stage: 'raw' | 'summary' | 'evergreen'): Promise<void> {
		const prevFm = this.snapshotFrontmatter(file);
		await this.patch(file, { distill: stage });
		const labels = { raw: 'Ham', summary: 'Özetlendi', evergreen: 'Çekirdek' };
		this.recordUndo({
			label: `Damıtma: ${labels[stage]} (${file.basename})`,
			previousPath: file.path,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: file.path,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/**
	 * Makes sure a project note lives in its own folder (`Name/Name.md`)
	 * and returns that folder's path.
	 */
	async ensureProjectFolder(project: TFile): Promise<string> {
		const parent = project.parent?.path ?? '';
		if (isFolderNote({ parent, basename: project.basename })) return parent;
		const folder = await this.uniqueFolder(joinPath(this.folders.projects, project.basename));
		await this.moveFile(project, joinPath(folder, `${lastSegment(folder)}.md`));
		return parentOf(project.path);
	}

	// -----------------------------------------------------------------------
	// Tasks

	async setTaskStatus(file: TFile, status: TaskStatus): Promise<void> {
		const prevFm = this.snapshotFrontmatter(file);
		const existing = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const parsedRepeat =
			typeof existing?.repeat === 'string'
				? existing.repeat.trim().toLowerCase()
				: undefined;
		const repeatRule: RecurrenceRule | undefined =
			parsedRepeat === 'daily' ||
			parsedRepeat === 'weekdays' ||
			parsedRepeat === 'weekly' ||
			parsedRepeat === 'biweekly' ||
			parsedRepeat === 'monthly'
				? parsedRepeat
				: undefined;

		if (status === 'done' && repeatRule) {
			const today = todayISO();
			const baseDate =
				typeof existing?.scheduled === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(existing.scheduled)
					? existing.scheduled
					: today;
			const nextDate = nextOccurrenceISO(baseDate < today ? today : baseDate, repeatRule);
			const patch: Patch = {
				status: 'todo',
				scheduled: nextDate,
				completed: today,
			};
			if (typeof existing?.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(existing.due)) {
				const delta = daysBetween(baseDate < today ? today : baseDate, nextDate);
				patch.due = addDays(existing.due, delta);
			}
			await this.patch(file, patch);
			this.recordUndo({
				label: `Tekrarlandı (${RECURRENCE_LABELS[repeatRule]} → ${nextDate}): ${file.basename}`,
				previousPath: file.path,
				currentPath: file.path,
				isFolder: false,
				notePreviousPath: file.path,
				noteCurrentPath: file.path,
				previousFrontmatter: prevFm,
			});
			return;
		}

		await this.patch(file, {
			status,
			completed: status === 'done' ? todayISO() : undefined,
		});
		const labelMap: Record<TaskStatus, string> = {
			todo: `Yeniden açıldı: ${file.basename}`,
			doing: `Yapılıyor: ${file.basename}`,
			done: `Tamamlandı: ${file.basename}`,
			dropped: `Bırakıldı: ${file.basename}`,
		};
		this.recordUndo({
			label: labelMap[status],
			previousPath: file.path,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: file.path,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Plans a task for a day; `null` removes the plan. */
	async scheduleTask(file: TFile, day: string | null): Promise<void> {
		const prevFm = this.snapshotFrontmatter(file);
		await this.patch(file, { scheduled: day ?? undefined });
		this.recordUndo({
			label: day ? `Planlandı (${day}): ${file.basename}` : `Plan kaldırıldı: ${file.basename}`,
			previousPath: file.path,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: file.path,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Updates any combination of task planning fields in one atomic write. */
	async updateTaskMeta(file: TFile, meta: TaskMetaPatch): Promise<void> {
		const prevFm = this.snapshotFrontmatter(file);
		const patch: Patch = {};
		if ('time' in meta) patch.time = meta.time ?? undefined;
		if ('estimate' in meta) patch.estimate = meta.estimate ?? undefined;
		if ('priority' in meta) patch.priority = meta.priority ?? undefined;
		if ('due' in meta) patch.due = meta.due ?? undefined;
		if ('scheduled' in meta) patch.scheduled = meta.scheduled ?? undefined;
		if ('area' in meta) patch.area = meta.area ? `[[${meta.area}]]` : undefined;
		if ('parent' in meta) patch.parent = meta.parent ? `[[${meta.parent}]]` : undefined;
		if ('repeat' in meta) patch.repeat = meta.repeat ?? undefined;
		await this.patch(file, patch);
		this.recordUndo({
			label: `Görev güncellendi: ${file.basename}`,
			previousPath: file.path,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: file.path,
			noteCurrentPath: file.path,
			previousFrontmatter: prevFm,
		});
	}

	/** Reverts a previously recorded UndoEntry (path + exact frontmatter). */
	async restoreUndo(entry: UndoEntry): Promise<void> {
		if (entry.currentPath !== entry.previousPath) {
			const current = this.app.vault.getAbstractFileByPath(entry.currentPath);
			if (!current) {
				throw new Error(`Geri alınacak kayıt bulunamadı: ${entry.currentPath}`);
			}
			if (entry.isFolder && current instanceof TFolder) {
				await this.ensureFolder(parentOf(entry.previousPath));
				await this.app.fileManager.renameFile(current, entry.previousPath);
			} else if (current instanceof TFile) {
				await this.ensureFolder(parentOf(entry.previousPath));
				await this.app.fileManager.renameFile(current, entry.previousPath);
			}
		}

		const note =
			this.app.vault.getAbstractFileByPath(entry.notePreviousPath) ??
			this.app.vault.getAbstractFileByPath(entry.noteCurrentPath);
		if (note instanceof TFile && note.extension === 'md') {
			await this.app.fileManager.processFrontMatter(note, (fm: Frontmatter) => {
				for (const key of Object.keys(fm)) {
					delete fm[key];
				}
				for (const [key, value] of Object.entries(entry.previousFrontmatter)) {
					fm[key] = value;
				}
			});
		}
	}

	/** Adds one finished focus session to a task in a single write. */
	async recordFocusSession(file: TFile, minutes: number): Promise<void> {
		await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
			const pomodoros = toCount(getField(fm, 'pomodoros'));
			const spent = toCount(getField(fm, 'spent'));
			setField(fm, 'pomodoros', pomodoros + 1);
			setField(fm, 'spent', spent + Math.max(0, Math.round(minutes)));
			const status = getField(fm, 'status');
			if (typeof status !== 'string' || normalizeToken(status) === 'todo') {
				setField(fm, 'status', 'doing');
			}
		});
	}

	// -----------------------------------------------------------------------
	// Placement

	async applyFix(fix: PlacementFix): Promise<void> {
		const target = this.app.vault.getAbstractFileByPath(fix.sourcePath);
		if (!target) throw new Error(`Bulunamadı: ${fix.sourcePath}`);
		if (fix.isFolder && target instanceof TFolder) {
			await this.moveFolder(target, fix.targetPath);
		} else if (target instanceof TFile) {
			await this.moveFile(target, fix.targetPath);
		}
	}

	async moveAttachmentToFolder(
		file: TFile,
		targetFolder: string,
		undoLabel?: string,
	): Promise<string> {
		const previousPath = file.path;
		await this.ensureFolder(targetFolder);
		const targetPath = await this.uniqueAttachmentPath(
			targetFolder,
			file.basename,
			file.extension,
		);
		if (targetPath === file.path) return file.path;
		await this.app.fileManager.renameFile(file, targetPath);
		this.recordUndo({
			label: undoLabel ?? `Dosya taşındı: ${file.name}`,
			previousPath,
			currentPath: file.path,
			isFolder: false,
			notePreviousPath: previousPath,
			noteCurrentPath: file.path,
			previousFrontmatter: {},
		});
		return file.path;
	}

	/**
	 * Imports an external binary file (drag-and-drop or file picker) directly
	 * into `3 Resources/` (or `3 Resources/<Area>/` when an Area is chosen).
	 */
	async importBinaryResource(
		rawFileName: string,
		data: ArrayBuffer,
		area?: string,
	): Promise<TFile> {
		const dotIdx = rawFileName.lastIndexOf('.');
		const rawBase = dotIdx > 0 ? rawFileName.slice(0, dotIdx) : rawFileName;
		const ext = dotIdx > 0 ? rawFileName.slice(dotIdx + 1).toLowerCase() : '';
		const cleanBase = sanitizeName(rawBase) || `Kaynak ${todayISO()}`;
		const areaFolder = area?.trim() ? sanitizeName(area.trim()) : '';
		const targetFolder = areaFolder
			? joinPath(this.folders.resources, areaFolder)
			: this.folders.resources;
		await this.ensureFolder(targetFolder);
		const targetPath =
			ext === 'md'
				? await this.uniqueFilePath(targetFolder, cleanBase)
				: await this.uniqueAttachmentPath(targetFolder, cleanBase, ext);
		return this.app.vault.createBinary(targetPath, data);
	}

	/**
	 * Finds or creates a Markdown `para: resource` companion note for a PDF,
	 * image, or document so the user can write Progressive Summarization notes
	 * alongside a non-Markdown asset.
	 */
	async openOrCreateCompanionNote(
		attachment: TFile,
		areaHint?: string,
	): Promise<{ file: TFile; created: boolean }> {
		const companionTitle = `${sanitizeName(attachment.basename) || 'Kaynak'} - Notlar`;
		const resolved = this.app.metadataCache.resolvedLinks;
		for (const md of this.app.vault.getMarkdownFiles()) {
			if (md.basename.toLowerCase() === companionTitle.toLowerCase()) {
				return { file: md, created: false };
			}
			const links = resolved?.[md.path];
			if (
				links &&
				links[attachment.path] &&
				md.path.startsWith(`${this.folders.resources}/`)
			) {
				return { file: md, created: false };
			}
		}

		const areaClean = areaHint?.trim();
		const body = `![[${attachment.path}]]\n\n## Öne çıkan notlar\n\n- `;
		const note = await this.createNote(
			this.folders.resources,
			companionTitle,
			body,
			{
				para: 'resource',
				status: 'active',
				distill: 'summary',
				area: areaClean ? `[[${areaClean}]]` : undefined,
				created: todayISO(),
			},
		);
		return { file: note, created: true };
	}

	// -----------------------------------------------------------------------
	// Helpers

	/** Updates frontmatter keys; `undefined` removes a key. */
	async patch(file: TFile, patch: Patch): Promise<void> {
		await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
			for (const [key, value] of Object.entries(patch)) setField(fm, key, value);
		});
	}

	private snapshotFrontmatter(file: TFile): Record<string, unknown> {
		const cache = this.app.metadataCache.getFileCache(file);
		return cloneFrontmatter(cache?.frontmatter);
	}

	private recordUndo(entry: Omit<UndoEntry, 'id' | 'createdAt'>): void {
		this.onUndoRecord?.(entry);
	}

	private async createNote(folder: string, title: string, body: string, frontmatter: Patch): Promise<TFile> {
		await this.ensureFolder(folder);
		const path = await this.uniqueFilePath(folder, title);
		const file = await this.app.vault.create(path, body ? `${body.trim()}\n` : '');
		await this.patch(file, frontmatter);
		return file;
	}

	private linkTo(target: TFile, sourcePath: string): string {
		return `[[${this.app.metadataCache.fileToLinktext(target, sourcePath, true)}]]`;
	}

	private async moveFile(file: TFile, targetPath: string): Promise<void> {
		const target = normalizePath(targetPath);
		if (target === file.path) return;
		const folder = parentOf(target);
		await this.ensureFolder(folder);
		const finalPath = await this.uniqueFilePath(folder, lastSegment(target).replace(/\.md$/, ''));
		await this.app.fileManager.renameFile(file, finalPath);
	}

	private async moveFolder(folder: TFolder, targetPath: string): Promise<void> {
		const target = normalizePath(targetPath);
		if (target === folder.path) return;
		await this.ensureFolder(parentOf(target));
		const finalPath = await this.uniqueFolder(target);
		await this.app.fileManager.renameFile(folder, finalPath);
	}

	private async ensureFolder(path: string): Promise<void> {
		const normalized = path ? normalizePath(path) : '';
		if (!normalized || normalized === '/') return;
		let current = '';
		for (const part of normalized.split('/')) {
			current = current ? `${current}/${part}` : part;
			const existing = this.app.vault.getAbstractFileByPath(current);
			if (!existing) {
				await this.app.vault.createFolder(current);
			} else if (!(existing instanceof TFolder)) {
				throw new Error(`Klasör yerine dosya var: ${current}`);
			}
		}
	}

	private async uniqueFilePath(folder: string, name: string): Promise<string> {
		const base = normalizePath(joinPath(folder, name));
		let candidate = `${base}.md`;
		for (let i = 2; this.exists(candidate); i++) candidate = `${base} ${i}.md`;
		return Promise.resolve(candidate);
	}

	private async uniqueAttachmentPath(
		folder: string,
		basename: string,
		extension: string,
	): Promise<string> {
		const ext = extension ? `.${extension}` : '';
		const base = normalizePath(joinPath(folder, basename));
		let candidate = `${base}${ext}`;
		for (let i = 2; this.exists(candidate); i++) candidate = `${base} ${i}${ext}`;
		return Promise.resolve(candidate);
	}

	private async uniqueFolder(path: string): Promise<string> {
		const base = normalizePath(path);
		let candidate = base;
		for (let i = 2; this.exists(candidate); i++) candidate = `${base} ${i}`;
		return Promise.resolve(candidate);
	}

	private exists(path: string): boolean {
		return this.app.vault.getAbstractFileByPath(path) instanceof TAbstractFile;
	}
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)

/** Characters Obsidian does not allow in file names or links. */
export function sanitizeName(text: string): string {
	return text
		.replace(/[\\/:*?"<>|#^[\]]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 80)
		.trim();
}

export function splitTitle(text: string): { title: string; body: string } {
	const trimmed = text.trim();
	const [first = '', ...rest] = trimmed.split('\n');
	const title = sanitizeName(first) || `Yakalama ${todayISO()}`;
	const body = rest.length > 0 || sanitizeName(first) !== first.trim() ? trimmed : '';
	return { title, body };
}

/** Finds a key case-insensitively (AI agents may write `Status`). */
function matchingKeys(fm: Frontmatter, key: string): string[] {
	const wanted = normalizeToken(key).replace(/-/g, '_');
	return Object.keys(fm).filter((k) => normalizeToken(k).replace(/-/g, '_') === wanted);
}

function getField(fm: Frontmatter, key: string): unknown {
	const k = matchingKeys(fm, key)[0];
	return k === undefined ? undefined : fm[k];
}

function setField(fm: Frontmatter, key: string, value: unknown): void {
	for (const k of matchingKeys(fm, key)) delete fm[k];
	if (value !== undefined) fm[key] = value;
}

function toCount(value: unknown): number {
	const n = typeof value === 'string' ? Number(value) : value;
	return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

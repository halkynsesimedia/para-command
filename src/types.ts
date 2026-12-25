/** PARA category of a container note. */
export type ParaKind = 'inbox' | 'project' | 'area' | 'resource' | 'archive';

/** Lifecycle of a container note (mainly projects). */
export type ContainerStatus = 'active' | 'waiting' | 'done' | 'dropped';

/** Lifecycle of a task note. */
export type TaskStatus = 'todo' | 'doing' | 'done' | 'dropped';

export type Priority = 1 | 2 | 3;

/** Lightweight CODE "Distill" maturity stage for resource notes. */
export type DistillStage = 'raw' | 'summary' | 'evergreen';

/** Built-in recurrence rule for routine/repeating tasks. */
export type RecurrenceRule =
	| 'daily'
	| 'weekdays'
	| 'weekly'
	| 'biweekly'
	| 'monthly';

/** A frontmatter value that could not be read as intended. */
export interface SchemaIssue {
	field: string;
	message: string;
}

/** Container data read from frontmatter. */
export interface ContainerData {
	kind: 'container';
	para: ParaKind;
	status: ContainerStatus;
	/** Raw link text of the area (without brackets). */
	areaLink?: string;
	due?: string;
	outcome?: string;
	/** Ongoing standard to maintain for `para: area` notes. */
	standard?: string;
	/** CODE "Distill" stage for `para: resource` notes. */
	distill?: DistillStage;
	created?: string;
	archived?: string;
	/** Old `next_action` field, shown read-only. */
	legacyNextAction?: string;
	issues: SchemaIssue[];
}

/** Task data read from frontmatter. */
export interface TaskData {
	kind: 'task';
	/** Raw link text of the project (without brackets). */
	projectLink?: string;
	/** Optional area link for standalone tasks that do not need a project. */
	areaLink?: string;
	/** Optional parent task link for subtask / dependency tracking. */
	parentLink?: string;
	/** Optional recurrence rule (advances `scheduled` when completed). */
	repeat?: RecurrenceRule;
	status: TaskStatus;
	scheduled?: string;
	time?: string;
	due?: string;
	estimate?: number;
	pomodoros: number;
	spent: number;
	priority?: Priority;
	completed?: string;
	created?: string;
	issues: SchemaIssue[];
}

export type ParsedNote = ContainerData | TaskData;

/** File facts the index keeps next to the parsed data. */
export interface FileInfo {
	path: string;
	basename: string;
	/** Parent folder path, '' for the vault root. */
	parent: string;
	mtime: number;
}

export type ContainerItem = FileInfo &
	ContainerData & {
		/** Resolved path of the area note, if the link resolves. */
		areaPath?: string;
	};

export type TaskItem = FileInfo &
	TaskData & {
		/** Resolved path of the project note, if the link resolves. */
		projectPath?: string;
		/** Resolved path of the area note, if the link resolves. */
		areaPath?: string;
		/** Resolved path of the parent task note, if the link resolves. */
		parentPath?: string;
	};

export type ParaItem = ContainerItem | TaskItem;

/** Non-Markdown file (PDF, image, office doc, media) inside a PARA folder. */
export interface AttachmentItem {
	kind: 'attachment';
	path: string;
	name: string;
	basename: string;
	extension: string;
	/** Parent folder path, '' for the vault root. */
	parent: string;
	mtime: number;
	size: number;
	/** PARA root bucket this file lives under. */
	para: ParaKind;
	/** Relative subfolder inside the PARA root (e.g. Project or Area name). */
	subpath?: string;
}

/** Folder names of the first-level PARA layout. */
export interface FolderSettings {
	inbox: string;
	projects: string;
	areas: string;
	resources: string;
	archive: string;
	/** Subfolder name for tasks inside a project (and inside the inbox). */
	tasks: string;
}

/** A suggested move that puts a note back into its PARA folder. */
export interface PlacementFix {
	/** File path, or folder path when `isFolder` is true. */
	sourcePath: string;
	targetPath: string;
	isFolder: boolean;
	reason: string;
}

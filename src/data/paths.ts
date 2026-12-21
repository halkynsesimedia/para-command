import type {
	ContainerItem,
	FolderSettings,
	ParaItem,
	ParaKind,
	PlacementFix,
	TaskItem,
} from '../types';

/**
 * First-level PARA folder layout (see roadmap 2.3). YAML is the source of
 * truth; folders mirror it. Pure module: no Obsidian imports.
 */

export function joinPath(...parts: string[]): string {
	return parts
		.map((p) => trimSlashes(p))
		.filter((p) => p !== '')
		.join('/');
}

export function trimSlashes(path: string): string {
	return path.trim().replace(/^\/+|\/+$/g, '');
}

export function lastSegment(path: string): string {
	const i = path.lastIndexOf('/');
	return i === -1 ? path : path.slice(i + 1);
}

export function parentOf(path: string): string {
	const i = path.lastIndexOf('/');
	return i === -1 ? '' : path.slice(0, i);
}

/** True when `path` is `root` itself or inside it. */
export function isUnder(path: string, root: string): boolean {
	const r = trimSlashes(root);
	if (r === '') return true;
	return path === r || path.startsWith(`${r}/`);
}

/** A folder note lives in a folder with the same name: `Foo/Foo.md`. */
export function isFolderNote(item: { parent: string; basename: string }): boolean {
	return item.parent !== '' && lastSegment(item.parent) === item.basename;
}

/** Folder that holds a project and its tasks, or null for a flat project note. */
export function projectFolderOf(project: ContainerItem): string | null {
	return isFolderNote(project) ? project.parent : null;
}

export function rootFolderFor(para: ParaKind, folders: FolderSettings): string {
	switch (para) {
		case 'inbox':
			return folders.inbox;
		case 'project':
			return folders.projects;
		case 'area':
			return folders.areas;
		case 'resource':
			return folders.resources;
		case 'archive':
			return folders.archive;
	}
}

/** Folder new tasks of a project go into. */
export function taskFolderFor(projectFolder: string, folders: FolderSettings): string {
	return joinPath(projectFolder, folders.tasks);
}

/** Folder for tasks without a project. */
export function unassignedTaskFolder(folders: FolderSettings): string {
	return joinPath(folders.inbox, folders.tasks);
}

/**
 * Returns the move that puts an item where the layout expects it, or
 * null when it is already in place.
 */
export function computePlacementFix(
	item: ParaItem,
	byPath: ReadonlyMap<string, ParaItem>,
	folders: FolderSettings,
): PlacementFix | null {
	return item.kind === 'task'
		? taskFix(item, byPath, folders)
		: containerFix(item, folders);
}

function taskFix(
	task: TaskItem,
	byPath: ReadonlyMap<string, ParaItem>,
	folders: FolderSettings,
): PlacementFix | null {
	const project = task.projectPath ? byPath.get(task.projectPath) : undefined;
	if (project && project.kind === 'container') {
		const folder = projectFolderOf(project);
		// A flat project must be fixed first; then its tasks follow.
		if (!folder || isUnder(task.parent, folder)) return null;
		return {
			sourcePath: task.path,
			targetPath: joinPath(taskFolderFor(folder, folders), `${task.basename}.md`),
			isFolder: false,
			reason: 'Görev, projesinin klasöründe değil.',
		};
	}
	const expected = unassignedTaskFolder(folders);
	if (isUnder(task.parent, expected)) return null;
	// Tasks whose project link does not resolve stay where they are.
	if (task.projectLink) return null;
	return {
		sourcePath: task.path,
		targetPath: joinPath(expected, `${task.basename}.md`),
		isFolder: false,
		reason: 'Projesiz görev, Inbox görev klasöründe değil.',
	};
}

function containerFix(
	item: ContainerItem,
	folders: FolderSettings,
): PlacementFix | null {
	const root = rootFolderFor(item.para, folders);
	const folderNote = isFolderNote(item);

	if (item.para === 'project') {
		if (folderNote && isUnder(item.parent, root)) return null;
		return folderNote
			? {
					sourcePath: item.parent,
					targetPath: joinPath(root, item.basename),
					isFolder: true,
					reason: 'Proje klasörü Projects altında değil.',
				}
			: {
					sourcePath: item.path,
					targetPath: joinPath(root, item.basename, `${item.basename}.md`),
					isFolder: false,
					reason: 'Proje kendi klasöründe değil.',
				};
	}

	if (isUnder(item.parent, root)) return null;
	// Folder notes (e.g. archived projects) move with their folder.
	if (folderNote && item.para !== 'inbox') {
		return {
			sourcePath: item.parent,
			targetPath: joinPath(root, item.basename),
			isFolder: true,
			reason: `Not ${root} klasöründe değil.`,
		};
	}
	return {
		sourcePath: item.path,
		targetPath: joinPath(root, `${item.basename}.md`),
		isFolder: false,
		reason: `Not ${root} klasöründe değil.`,
	};
}

/**
 * Classifies a non-Markdown file by which PARA root folder contains it,
 * returning its `para` kind and optional relative subfolder inside that root.
 */
export function classifyAttachmentPath(
	parentPath: string,
	folders: FolderSettings,
): { para: ParaKind; subpath?: string } | null {
	const roots: Array<{ para: ParaKind; root: string }> = [
		{ para: 'project', root: trimSlashes(folders.projects) },
		{ para: 'area', root: trimSlashes(folders.areas) },
		{ para: 'resource', root: trimSlashes(folders.resources) },
		{ para: 'inbox', root: trimSlashes(folders.inbox) },
		{ para: 'archive', root: trimSlashes(folders.archive) },
	];
	for (const { para, root } of roots) {
		if (!root) continue;
		if (parentPath === root) {
			return { para };
		}
		if (parentPath.startsWith(`${root}/`)) {
			const subpath = parentPath.slice(root.length + 1);
			return { para, subpath: subpath || undefined };
		}
	}
	return null;
}

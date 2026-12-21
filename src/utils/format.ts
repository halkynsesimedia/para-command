import { daysBetween } from './dates';

export interface DueBadge {
	text: string;
	urgent: boolean;
}

/** Formats days remaining until a `YYYY-MM-DD` date. */
export function formatDueBadge(due: string, today: string): DueBadge {
	const diff = daysBetween(today, due);
	if (diff < 0) return { text: `${Math.abs(diff)} gün geçti`, urgent: true };
	if (diff === 0) return { text: 'Bugün', urgent: true };
	if (diff === 1) return { text: 'Yarın', urgent: true };
	if (diff <= 3) return { text: `${diff} gün kaldı`, urgent: true };
	return { text: `${diff} gün kaldı`, urgent: false };
}

/** Formats minutes compactly (e.g. `45 dk`, `1 sa 30 dk`). */
export function formatMinutes(minutes: number): string {
	const total = Math.max(0, Math.round(minutes));
	if (total < 60) return `${total} dk`;
	const h = Math.floor(total / 60);
	const m = total % 60;
	return m === 0 ? `${h} sa` : `${h} sa ${m} dk`;
}

/** Formats byte counts into compact human-readable file sizes. */
export function formatFileSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
	const kb = bytes / 1024;
	if (kb < 1024) return `${Math.round(kb)} KB`;
	const mb = kb / 1024;
	return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif']);
const TABLE_EXTS = new Set(['xls', 'xlsx', 'csv', 'ods']);
const VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'mkv', 'avi']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac']);
const DOC_EXTS = new Set([
	'pdf',
	'doc',
	'docx',
	'odt',
	'rtf',
	'txt',
	'ppt',
	'pptx',
	'odp',
	'epub',
]);

export type AttachmentFormatKind = 'doc' | 'image' | 'data';

/** True when the file extension can be rendered inside an `<img>` tag. */
export function isImageExtension(extension: string): boolean {
	return IMAGE_EXTS.has(extension.toLowerCase());
}

/** Buckets non-Markdown extensions into Document, Image, or Data/Media. */
export function classifyAttachmentFormat(extension: string): AttachmentFormatKind {
	const ext = extension.toLowerCase();
	if (IMAGE_EXTS.has(ext)) return 'image';
	if (DOC_EXTS.has(ext)) return 'doc';
	return 'data';
}

/** Maps a file extension to an Obsidian Lucide icon name. */
export function iconForExtension(extension: string): string {
	const ext = extension.toLowerCase();
	if (IMAGE_EXTS.has(ext)) return 'image';
	if (TABLE_EXTS.has(ext)) return 'table';
	if (VIDEO_EXTS.has(ext)) return 'film';
	if (AUDIO_EXTS.has(ext)) return 'music';
	if (DOC_EXTS.has(ext)) return 'file-text';
	return 'paperclip';
}

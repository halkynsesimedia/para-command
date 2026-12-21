/**
 * Extracts a short single-line preview from markdown content after stripping
 * YAML frontmatter and basic heading/list markers. Pure helper.
 */
export function extractExcerpt(content: string, maxLength = 150): string {
	let body = content;
	if (body.startsWith('---')) {
		const end = body.indexOf('\n---', 3);
		if (end !== -1) {
			const afterFence = body.indexOf('\n', end + 4);
			body = afterFence === -1 ? '' : body.slice(afterFence + 1);
		}
	}

	const lines = body
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0 && !line.startsWith('```'))
		.map((line) => line.replace(/^#{1,6}\s+/, '').replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, ''));

	const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
	if (joined.length <= maxLength) return joined;
	return `${joined.slice(0, maxLength - 1).trimEnd()}…`;
}

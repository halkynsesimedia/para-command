/**
 * High-contrast hero header with condensed bold uppercase display text
 * and the signature square crimson period. Supports an optional `rightSlot`
 * (e.g. the data-driven dot-matrix mood field on `BUGÜN.`).
 * DOM APIs only (no innerHTML).
 */
export function renderHero(
	parent: HTMLElement,
	options: {
		eyebrow?: string;
		heading: string;
		subtitle: string;
		metric?: { value: string; caption: string };
		rightSlot?: (container: HTMLElement) => void;
	},
): HTMLElement {
	const hero = parent.createDiv({ cls: 'para-hero' });
	const left = hero.createDiv({ cls: 'para-hero-main' });

	if (options.eyebrow) {
		left.createDiv({ cls: 'para-hero-eyebrow', text: options.eyebrow });
	}

	const titleRow = left.createDiv({ cls: 'para-hero-title-row' });
	const title = titleRow.createEl('h1', { cls: 'para-title', text: options.heading });
	title.createSpan({ cls: 'para-square-dot', attr: { 'aria-hidden': 'true' } });

	if (options.metric) {
		const metric = titleRow.createDiv({ cls: 'para-hero-metric' });
		metric.createDiv({ cls: 'para-hero-metric-val', text: options.metric.value });
		metric.createDiv({ cls: 'para-hero-metric-cap', text: options.metric.caption });
	}

	left.createEl('p', { cls: 'para-subtitle', text: options.subtitle });

	if (options.rightSlot) {
		const right = hero.createDiv({ cls: 'para-hero-side' });
		options.rightSlot(right);
	}

	return hero;
}

/** Renders a clean minimal empty state with optional action button. */
export function renderEmptyState(
	parent: HTMLElement,
	options: {
		title: string;
		description: string;
		actionLabel?: string;
		onAction?: () => void;
	},
): HTMLElement {
	const box = parent.createDiv({ cls: 'para-empty' });
	box.createDiv({ cls: 'para-empty-title', text: options.title });
	box.createDiv({ cls: 'para-empty-desc', text: options.description });
	if (options.actionLabel && options.onAction) {
		const btn = box.createEl('button', {
			cls: 'para-btn para-btn-primary',
			text: options.actionLabel,
			attr: { type: 'button' },
		});
		btn.addEventListener('click', options.onAction);
	}
	return box;
}

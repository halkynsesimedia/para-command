import { setIcon } from 'obsidian';

export interface KpiCardOptions {
	featured?: boolean;
	icon: string;
	label: string;
	badge: string;
	badgeTone: 'neutral' | 'ok' | 'warn';
	value: string;
	detail: string;
	ratio: number;
	title?: string;
	onClick?: () => void;
}

/**
 * Shared 4-card Bento KPI strip container and card builder used across
 * Today, Planner, Projects, Inbox, Areas, and Resources views.
 */
export function renderKpiStrip(
	parent: HTMLElement,
	ariaLabel: string,
	cards: KpiCardOptions[],
): HTMLElement {
	const strip = parent.createDiv({
		cls: 'para-kpi-strip',
		attr: { 'aria-label': ariaLabel },
	});
	for (const opts of cards) {
		createKpiCard(strip, opts);
	}
	return strip;
}

export function createKpiCard(parent: HTMLElement, opts: KpiCardOptions): void {
	const tag = opts.onClick ? 'button' : 'div';
	const attr: Record<string, string> = {};
	if (opts.onClick) attr.type = 'button';
	if (opts.title) attr.title = opts.title;

	const card = parent.createEl(tag, {
		cls: opts.featured
			? 'para-kpi-card para-kpi-card-featured'
			: 'para-kpi-card',
		attr,
	});
	if (opts.onClick) {
		card.addEventListener('click', opts.onClick);
	}

	const head = card.createDiv({ cls: 'para-kpi-head' });
	const left = head.createDiv({ cls: 'para-kpi-label-wrap' });
	const iconEl = left.createSpan({ cls: 'para-kpi-icon' });
	setIcon(iconEl, opts.icon);
	left.createSpan({ cls: 'para-kpi-label', text: opts.label });

	const badgeCls =
		opts.badgeTone === 'warn'
			? 'para-kpi-badge para-kpi-badge-warn'
			: opts.badgeTone === 'ok'
				? 'para-kpi-badge para-kpi-badge-ok'
				: 'para-kpi-badge';
	head.createSpan({ cls: badgeCls, text: opts.badge });

	const valRow = card.createDiv({ cls: 'para-kpi-value-row' });
	valRow.createSpan({ cls: 'para-kpi-value', text: opts.value });
	valRow.createSpan({ cls: 'para-kpi-detail', text: opts.detail });

	const track = card.createDiv({ cls: 'para-kpi-track' });
	const fill = track.createDiv({ cls: 'para-kpi-fill' });
	fill.style.width = `${Math.max(0, Math.min(100, Math.round(opts.ratio * 100)))}%`;
}

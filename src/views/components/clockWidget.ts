import {
	drawDot,
	layoutText,
	prefersReducedMotion,
	resolveDotColor,
	WH,
} from './dotCanvas';

const TR_DAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'] as const;
const TR_MONTHS_SHORT = [
	'Oca',
	'Şub',
	'Mar',
	'Nis',
	'May',
	'Haz',
	'Tem',
	'Ağu',
	'Eyl',
	'Eki',
	'Kas',
	'Ara',
] as const;

export interface HeroClockOptions {
	/** Planned task hours (0–23) for the selected day shown on the 24h dot strip. */
	plannedHours: readonly number[];
	/** Called when the user clicks the clock widget (e.g. jump to Focus Timer). */
	onClick?: () => void;
}

const CLOCK_W = 318;
const CLOCK_H = 88;
const ACCENT = '#ff5a1f';

/**
 * Nothing OS / Braun inspired hybrid Canvas 2D clock widget for the `BUGÜN.` hero:
 * - Left: circular analog dial with chunky dot-matrix hour hand, thin minute hand,
 *   and sweeping Signal Orange (`#ff5a1f`) second hand.
 * - Right top: live 5×7 dot-matrix `HH:MM` digital clock + Turkish date label.
 * - Right bottom: 24-hour day progress dot timeline marking elapsed hours,
 *   current hour, and scheduled task hours.
 * Automatically adapts to Light/Dark mode and cleans up its RAF loop on disconnect.
 */
export function renderHeroClockWidget(
	parent: HTMLElement,
	options: HeroClockOptions,
): HTMLElement {
	const wrap = parent.createDiv({
		cls: 'para-hero-clock',
		attr: {
			role: 'button',
			tabindex: '0',
			title: 'Odak sayacını aç',
		},
	});

	if (options.onClick) {
		const cb = options.onClick;
		wrap.addEventListener('click', cb);
		wrap.addEventListener('keydown', (evt) => {
			if (evt.key === 'Enter' || evt.key === ' ') {
				evt.preventDefault();
				cb();
			}
		});
	}

	const canvas = wrap.createEl('canvas', { cls: 'para-hero-clock-canvas' });
	const ctx = canvas.getContext('2d');
	if (!ctx) return wrap;

	const plannedSet = new Set(
		options.plannedHours.filter((h) => Number.isInteger(h) && h >= 0 && h < 24),
	);
	const reduce = prefersReducedMotion();

	let dpr = 1;
	const resize = (): void => {
		const rect = wrap.getBoundingClientRect();
		const scale = rect.width > 0 ? rect.width / CLOCK_W : 1;
		dpr = Math.min(3, (window.devicePixelRatio || 1) * scale);
		canvas.width = Math.max(1, Math.round(CLOCK_W * dpr));
		canvas.height = Math.max(1, Math.round(CLOCK_H * dpr));
	};
	resize();

	const ro = new ResizeObserver(resize);
	ro.observe(wrap);

	let raf = 0;
	let timer: number | null = null;

	const drawFrame = (): void => {
		if (!wrap.isConnected) {
			cleanup();
			return;
		}
		const now = new Date();
		const hours = now.getHours();
		const minutes = now.getMinutes();
		const seconds = now.getSeconds();
		const millis = now.getMilliseconds();

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, CLOCK_W, CLOCK_H);

		// 1. Left: Minimal analog dot-hand clock dial
		const cx = 44;
		const cy = 44;
		const r = 32;

		ctx.fillStyle = resolveDotColor('#2b2b31');
		ctx.beginPath();
		ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
		ctx.fill();

		ctx.fillStyle = resolveDotColor('#161618');
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fill();

		// 12 hour marker dots (cardinal dots slightly larger)
		for (let i = 0; i < 12; i++) {
			const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
			const isCardinal = i % 3 === 0;
			const tr = r - 5;
			drawDot(
				ctx,
				cx + Math.cos(ang) * tr,
				cy + Math.sin(ang) * tr,
				isCardinal ? 1.5 : 0.9,
				isCardinal ? '#85858e' : '#52525b',
			);
		}

		// Chunky dot-matrix hour hand
		const hAng = (((hours % 12) + minutes / 60) / 12) * Math.PI * 2 - Math.PI / 2;
		for (let d = 5; d <= 16; d += 3.6) {
			drawDot(
				ctx,
				cx + Math.cos(hAng) * d,
				cy + Math.sin(hAng) * d,
				1.9,
				WH,
			);
		}

		// Crisp thin minute hand
		const mAng = ((minutes + seconds / 60) / 60) * Math.PI * 2 - Math.PI / 2;
		ctx.strokeStyle = resolveDotColor('#c8c8d0');
		ctx.lineWidth = 1.6;
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo(cx, cy);
		ctx.lineTo(cx + Math.cos(mAng) * 23, cy + Math.sin(mAng) * 23);
		ctx.stroke();

		// Sweeping Signal Orange second hand
		const secFrac = reduce ? seconds : seconds + millis / 1000;
		const sAng = (secFrac / 60) * Math.PI * 2 - Math.PI / 2;
		ctx.strokeStyle = ACCENT;
		ctx.lineWidth = 1.25;
		ctx.beginPath();
		ctx.moveTo(cx - Math.cos(sAng) * 5, cy - Math.sin(sAng) * 5);
		ctx.lineTo(cx + Math.cos(sAng) * 26, cy + Math.sin(sAng) * 26);
		ctx.stroke();

		// Pivot cap
		drawDot(ctx, cx, cy, 2.5, ACCENT);
		drawDot(ctx, cx, cy, 1.1, '#ffffff');

		// 2. Right top: Live 5×7 Dot-Matrix HH:MM + Turkish date (fixed layout — zero jitter!)
		const hh = String(hours).padStart(2, '0');
		const mm = String(minutes).padStart(2, '0');
		const blinkAlpha = reduce
			? 1
			: 0.25 + 0.75 * (0.5 + 0.5 * Math.cos((millis / 1000) * Math.PI * 2));
		const rightX = 96;
		const dotStep = 4.6;
		const digitY = 17;

		const hhGlyph = layoutText(hh);
		for (let row = 0; row < 7; row++) {
			for (let col = 0; col < hhGlyph.w; col++) {
				if (hhGlyph.set.has(`${col},${row}`)) {
					drawDot(ctx, rightX + col * dotStep + 2, digitY + row * dotStep, 1.75, WH);
				}
			}
		}

		// Fixed-position breathing colon dots (never shifts MM!)
		const colonX = rightX + (hhGlyph.w + 1.5) * dotStep;
		drawDot(ctx, colonX, digitY + 2 * dotStep, 1.75, ACCENT, blinkAlpha);
		drawDot(ctx, colonX, digitY + 4 * dotStep, 1.75, ACCENT, blinkAlpha);

		const mmStartX = rightX + (hhGlyph.w + 3.5) * dotStep;
		const mmGlyph = layoutText(mm);
		for (let row = 0; row < 7; row++) {
			for (let col = 0; col < mmGlyph.w; col++) {
				if (mmGlyph.set.has(`${col},${row}`)) {
					drawDot(ctx, mmStartX + col * dotStep + 2, digitY + row * dotStep, 1.75, WH);
				}
			}
		}

		// Date label + subtle AM/PM-style seconds readout aligned right
		const dayName = TR_DAYS_SHORT[now.getDay()] ?? '';
		const monthName = TR_MONTHS_SHORT[now.getMonth()] ?? '';
		const dateText = `${dayName} ${now.getDate()} ${monthName}`;
		ctx.font = '600 11.5px var(--font-interface, system-ui, -apple-system, sans-serif)';
		ctx.fillStyle = resolveDotColor('#85858e');
		ctx.textAlign = 'right';
		ctx.textBaseline = 'top';
		ctx.fillText(dateText, CLOCK_W - 16, 17);

		ctx.font = '700 11px var(--font-monospace, ui-monospace, monospace)';
		ctx.fillStyle = ACCENT;
		ctx.fillText(`:${String(seconds).padStart(2, '0')}`, CLOCK_W - 16, 35);

		// 3. Right bottom: 24-hour dot timeline strip
		const stripStart = rightX;
		const stripEnd = CLOCK_W - 16;
		const stripStep = (stripEnd - stripStart) / 23;
		const stripY = 66;
		for (let h = 0; h < 24; h++) {
			const hx = stripStart + h * stripStep;
			const isNow = h === hours;
			const isPast = h < hours;
			const hasTask = plannedSet.has(h);
			const color = isNow
				? ACCENT
				: hasTask
					? '#facc15'
					: isPast
						? WH
						: '#36363e';
			const rad = isNow ? 3.2 : hasTask ? 2.6 : 1.9;
			drawDot(ctx, hx, stripY, rad, color, isPast && !hasTask && !isNow ? 0.55 : 1);
		}
	};

	const cleanup = (): void => {
		ro.disconnect();
		if (raf) {
			window.cancelAnimationFrame(raf);
			raf = 0;
		}
		if (timer !== null) {
			window.clearInterval(timer);
			timer = null;
		}
	};

	if (reduce) {
		drawFrame();
		timer = window.setInterval(drawFrame, 1000);
	} else {
		// Clean 60fps requestAnimationFrame loop for silky smooth second hand & colon pulse
		const tick = (): void => {
			raf = 0;
			if (!wrap.isConnected) {
				cleanup();
				return;
			}
			drawFrame();
			raf = window.requestAnimationFrame(tick);
		};
		raf = window.requestAnimationFrame(tick);
	}

	return wrap;
}

/**
 * Shared Canvas 2D dot-matrix rendering primitives (inspired by `doc/embed.html`).
 * Self-cleaning: cancels `requestAnimationFrame` and disconnects `ResizeObserver`
 * immediately when the host element leaves the DOM.
 */

export const CW = 280;
export const CH = 296;
export const PAD = 24;
export const VW = CW - PAD * 2;
export const VX = PAD;
export const VY = 80;
export const NEVER = -1e9;

export const ACC_FALLBACK = '#ff5a1f';
export const WH = '#f2f2ef';
export const DIM = '#85858e';
export const OFF = '#2b2b31';
export const GRID = '#36363e';

const GLYPHS: Record<string, readonly string[]> = {
	'0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
	'1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
	'2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
	'3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
	'4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
	'5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
	'6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
	'7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
	'8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
	'9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
	'%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
	'/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
	':': ['0', '0', '1', '0', '1', '0', '0'],
	'-': ['000', '000', '000', '111', '000', '000', '000'],
	'+': ['000', '010', '010', '111', '010', '010', '000'],
	' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

export interface GlyphLayout {
	w: number;
	dots: Array<[number, number]>;
	set: Set<string>;
}

export function layoutText(text: string, offset = 0): GlyphLayout {
	let col = 0;
	const dots: Array<[number, number]> = [];
	for (const ch of text) {
		const g = GLYPHS[ch] ?? GLYPHS[' ']!;
		const w = g[0]?.length ?? 3;
		for (let r = 0; r < 7; r++) {
			const row = g[r] ?? '';
			for (let k = 0; k < w; k++) {
				if (row[k] === '1') dots.push([col + k + offset, r]);
			}
		}
		col += w + 1;
	}
	return {
		w: Math.max(0, col - 1),
		dots,
		set: new Set(dots.map(([c, r]) => `${c},${r}`)),
	};
}

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const easeOutQuint = (t: number): number => 1 - Math.pow(1 - clamp(t), 5);
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp(t), 3);

export function seededRandom(seed: number): () => number {
	let s = Math.max(1, seed | 0);
	return () => {
		s = (s * 16807) % 2147483647;
		return s / 2147483647;
	};
}

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

export interface WidgetImpl {
	draw: (t: number) => void;
	busy: (t: number) => boolean;
}

export interface DrawCtx {
	ctx: CanvasRenderingContext2D;
	accent: string;
	reduce: boolean;
	getHover: () => [number, number] | null;
	isInside: () => boolean;
	wake: () => void;
}

export function isLightTheme(): boolean {
	return (
		typeof document !== 'undefined' &&
		document.body.classList.contains('theme-light')
	);
}

const LIGHT_COLOR_MAP: Readonly<Record<string, string>> = {
	'#f2f2ef': '#161618',
	'#ededef': '#161618',
	'#ffffff': '#161618',
	'#c8c8d0': '#27272a',
	'#a1a1aa': '#52525b',
	'#85858e': '#63636b',
	'#71717a': '#6e6e77',
	'#52525b': '#a1a1aa',
	'#36363e': '#d5d5cf',
	'#34343c': '#c6c6c0',
	'#2b2b31': '#e4e4df',
	'#27272e': '#d8d8d2',
	'#1d1d22': '#e4e4df',
	'#26c485': '#139a62',
	'#22c55e': '#139a62',
	'#facc15': '#d97706',
	'#fde047': '#d97706',
	'#38bdf8': '#0284c7',
	'#a78bfa': '#7c3aed',
};

export function resolveDotColor(color: string): string {
	if (!isLightTheme()) return color;
	return LIGHT_COLOR_MAP[color.toLowerCase()] ?? color;
}

export function drawDot(
	ctx: CanvasRenderingContext2D,
	cx: number,
	cy: number,
	r: number,
	color: string,
	alpha = 1,
): void {
	if (alpha <= 0 || r <= 0) return;
	ctx.globalAlpha = alpha;
	ctx.fillStyle = resolveDotColor(color);
	ctx.beginPath();
	ctx.arc(cx, cy, r, 0, Math.PI * 2);
	ctx.fill();
	ctx.globalAlpha = 1;
}

export function drawText(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	y: number,
	size: number,
	color: string,
	weight = 400,
	align: CanvasTextAlign = 'left',
	alpha = 1,
): void {
	ctx.globalAlpha = alpha;
	ctx.font = `${weight} ${size}px var(--font-interface, system-ui, -apple-system, sans-serif)`;
	ctx.fillStyle = resolveDotColor(color);
	ctx.textAlign = align;
	ctx.textBaseline = 'top';
	ctx.fillText(text, x, y);
	ctx.globalAlpha = 1;
}

export function drawRoundRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
): void {
	ctx.beginPath();
	if (typeof ctx.roundRect === 'function') {
		ctx.roundRect(x, y, w, h, r);
	} else {
		ctx.rect(x, y, w, h);
	}
}

export function drawHeader(
	ctx: CanvasRenderingContext2D,
	title: string,
	subtitle: string,
): void {
	drawText(ctx, title, PAD, PAD + 1, 14, WH, 600);
	drawText(ctx, subtitle, PAD, PAD + 22, 12, DIM, 400);
}

export interface FlipState {
	lit?: boolean;
	p?: number;
	from?: boolean;
	to?: boolean;
}

export function drawDisc(
	ctx: CanvasRenderingContext2D,
	cx: number,
	cy: number,
	r: number,
	onColor: string,
	offColor: string,
	state: FlipState,
): void {
	if (state.p === undefined) {
		drawDot(ctx, cx, cy, r, state.lit ? onColor : offColor);
		return;
	}
	const p = state.p;
	const sx = Math.abs(Math.cos(Math.PI * p));
	const face = p < 0.5 ? state.from : state.to;
	ctx.fillStyle = resolveDotColor('#34343c');
	ctx.beginPath();
	ctx.ellipse(
		cx + (p < 0.5 ? 1 : -1) * r * (1 - sx) * 0.35,
		cy,
		Math.max(r * sx, r * 0.12),
		r,
		0,
		0,
		Math.PI * 2,
	);
	ctx.fill();
	ctx.fillStyle = resolveDotColor(face ? onColor : offColor);
	ctx.beginPath();
	ctx.ellipse(cx, cy, Math.max(r * sx, 0.4), r, 0, 0, Math.PI * 2);
	ctx.fill();
}

export function truncateLabel(text: string, max: number): string {
	return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

export function mountWidget(
	card: HTMLElement,
	factory: (dc: DrawCtx) => WidgetImpl,
): void {
	const canvas = card.createEl('canvas');
	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	const rawAccent = getComputedStyle(card).getPropertyValue('--dot-accent').trim();
	const accent = rawAccent || ACC_FALLBACK;
	const reduce = prefersReducedMotion();

	let dpr = 1;
	const resize = (): void => {
		const width = card.getBoundingClientRect().width;
		dpr = Math.min(3, (window.devicePixelRatio || 1) * (width / CW || 1));
		canvas.width = Math.max(1, Math.round(CW * dpr));
		canvas.height = Math.max(1, Math.round(CH * dpr));
	};
	resize();

	const ro = new ResizeObserver(resize);
	ro.observe(card);

	let hover: [number, number] | null = null;
	let inside = false;
	let raf = 0;

	const wake = (): void => {
		if (!raf && card.isConnected) {
			raf = window.requestAnimationFrame(frame);
		}
	};

	const toLocal = (evt: PointerEvent): [number, number] => {
		const rect = card.getBoundingClientRect();
		const k = rect.width / CW || 1;
		return [(evt.clientX - rect.left) / k, (evt.clientY - rect.top) / k];
	};

	card.addEventListener('pointermove', (evt) => {
		hover = toLocal(evt);
		inside = true;
		wake();
	});
	card.addEventListener('pointerleave', () => {
		hover = null;
		inside = false;
		wake();
	});

	const impl = factory({
		ctx,
		accent,
		reduce,
		getHover: () => hover,
		isInside: () => inside,
		wake,
	});

	const cleanup = (): void => {
		ro.disconnect();
		if (raf) {
			window.cancelAnimationFrame(raf);
			raf = 0;
		}
	};

	function frame(): void {
		raf = 0;
		if (!card.isConnected) {
			cleanup();
			return;
		}
		const t = performance.now() / 1000;
		ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx!.clearRect(0, 0, CW, CH);
		impl.draw(t);
		if (impl.busy(t)) {
			raf = window.requestAnimationFrame(frame);
		}
	}

	frame();
}

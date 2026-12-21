# Dot Widgets — prompt for Claude / Codex / Cursor

Скопируй текст ниже целиком и отправь своей нейросети вместе с папкой `component/` из архива.
Copy everything below and send it to your AI together with the `component/` folder.

---

Integrate the **Dot Widgets** component into my project.

**What it is:** Six dot-matrix widgets: steps on flip discs, sleep made of falling grains, a live heart-rate oscilloscope, a focus timer whose minutes burn away, weather with morphing digits and a training streak.

**Files** (in `component/`):
- `dotwidgets.css`
- `dotwidgets.js`
- `example.html` — a working example page, use it as the reference.

**How it works:** Any element with the class `bd-dotwidgets` becomes the component. The script initializes every such element on its own, including elements added later (React/Vue re-renders, modals, pagination). 

**Steps:**
1. Copy `dotwidgets.css`, `dotwidgets.js` into the project's static assets.
2. Load the font globally: `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500&display=swap">`.
3. Load `dotwidgets.css` globally (layout / head / global styles).
4. Load `dotwidgets.js` **once** on the client, after the markup: a `<script src>` at the end of `<body>`; in Next.js `<Script src="/dotwidgets.js" strategy="afterInteractive" />`; in Vite/React `useEffect(() => { import('./dotwidgets.js') }, [])` in the root component. Do not rewrite the script into React state — it manages its own DOM and animation frame.
5. Place the markup from `example.html` where I ask (keep the structure and class names).
6. Adjust size and colors only through CSS variables on the element or a parent:


7. Check: hover and press each instance, no console errors, keyboard focus is visible, `prefers-reduced-motion` keeps it static.

Manual init for unusual cases: `window.Buddilov.dotwidgets.mount(element)`.

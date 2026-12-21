# Dot Widgets

Шесть виджетов на точечной матрице: шаги на переворачивающихся дисках, сон из сыплющихся точек, живой осциллограф пульса, фокус-таймер с сгорающими минутами, погода с перетекающими цифрами и серия тренировок.

Автор: t.me/buddilovv

## Как это работает
- Каждый виджет — `<div class="bd-dot" data-widget="…">`, можно ставить по одному.
- **steps** — `data-steps`, `data-goal`, `data-hourly` (23 значения по часам). Наведи на график — шаги за час. `element.bdDot.set(8690)` — диски перевернутся на новое число.
- **sleep** — `data-phases="Deep:84,Light:204,REM:120,Awake:24"` (минуты). Наведи на столбец — длительность фазы, клик — пересыпать.
- **heart** — `data-bpm`, `data-max`, `data-min`: живой осциллограф.
- **focus** — настоящий таймер на `data-minutes` (до 30): клик старт/пауза, события `dot:start`, `dot:pause`, `dot:done`.
- **weather** — `data-now` и `data-later` в формате `температура|подпись|H/L|ветер|осадки`. Наведи (на телефоне — тап) — цифры перетекают в прогноз.
- **training** — `data-days` (уровни 0–10 по дням), `data-today`, `data-streak`. Клик — отметить тренировку, серия +1, событие `dot:training`.
- Виджеты вне экрана не рисуются. Цвет акцента — `--dot-accent`.

## Что внутри
- `component/dotwidgets.css` — **визуал**: размеры, цвета, шрифт. Действует только на элементы с классом `bd-dotwidgets`, остальной сайт не трогает.
- `component/dotwidgets.js` — **анимация и поведение**. Без зависимостей. Сам оживляет все элементы с классом `bd-dotwidgets`, даже добавленные позже.
- `component/example.html` — пример страницы. Открой в браузере.
- `embed.html` — готовый блок для Tilda / Framer / Webflow (одна вставка).
- `AI-PROMPT.md` — текст для Claude / Codex / Cursor: скопировал, отправил, нейросеть поставит сама.
- `showcase/` — видео из поста.

## Поставить через нейросеть (проще всего)
Открой `AI-PROMPT.md`, скопируй всё и отправь в Claude, Codex или Cursor вместе с папкой `component/`. Допиши, какие места заменить.

## Поставить в Tilda / Framer / Webflow
Скопируй `embed.html` целиком (или нажми кнопку в боте) и вставь:
- **Tilda:** блок T123 «HTML-код» → вставить → опубликовать.
- **Framer:** Insert → Embed → HTML → вставить.
- **Webflow:** Add → Code Embed → вставить → опубликовать.

## Поставить вручную
1. В `<head>`: шрифт `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500&display=swap">` и `<link rel="stylesheet" href="dotwidgets.css">`.
2. Вставь разметку из `example.html`.
3. Перед `</body>`: `<script src="dotwidgets.js"></script>` — один раз на страницу.

## Настройка
Через CSS-переменные — прямо в `style` элемента или в своём CSS:



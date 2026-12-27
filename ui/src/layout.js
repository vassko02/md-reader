const MIN_RATIO = 15;
const MAX_RATIO = 85;

/** Draggable and keyboard operable divider between the source and the preview. */
export function createSplitter(main, splitter) {
  let ratio = Number(localStorage.getItem('ratio')) || 50;

  function apply(value) {
    ratio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, value));
    main.style.setProperty('--ratio', `${ratio}%`);
    splitter.setAttribute('aria-valuenow', String(Math.round(ratio)));
    localStorage.setItem('ratio', String(ratio));
  }

  const stacked = () => getComputedStyle(main).flexDirection === 'column';

  splitter.addEventListener('pointerdown', (event) => splitter.setPointerCapture(event.pointerId));
  splitter.addEventListener('pointermove', (event) => {
    if (!splitter.hasPointerCapture(event.pointerId)) return;
    const box = main.getBoundingClientRect();
    const position = stacked() ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width;
    apply(position * 100);
  });
  splitter.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -2, ArrowUp: -2, ArrowRight: 2, ArrowDown: 2 }[event.key];
    if (!step) return;
    event.preventDefault();
    apply(ratio + step);
  });
  apply(ratio);
}

/** Scrolls the other pane to the same source line; only the pane under the pointer leads. */
export function syncScrolling({ raw, preview, rawScroller, previewScroller }) {
  let leader = null;
  const lead = (name) => () => (leader = name);
  const rawPane = document.querySelector('#raw');
  for (const type of ['pointerenter', 'focusin', 'wheel']) {
    rawPane.addEventListener(type, lead('raw'), { passive: true });
    previewScroller.addEventListener(type, lead('preview'), { passive: true });
  }
  rawPane.addEventListener(
    'scroll',
    () => {
      if (leader !== 'raw' || document.body.dataset.view !== 'split') return;
      previewScroller.scrollTop = preview.offsetOfLine(raw.topLine());
    },
    { capture: true, passive: true },
  );
  previewScroller.addEventListener(
    'scroll',
    () => {
      if (leader !== 'preview' || document.body.dataset.view !== 'split') return;
      rawScroller().scrollTop = raw.offsetOfLine(preview.topLine(previewScroller.scrollTop));
    },
    { passive: true },
  );
}

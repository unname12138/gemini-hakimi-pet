/**
 * Companion speech bubble window (`bubbleWin`) renderer logic.
 * Handles speech bubble typewriter rendering, inner thought float,
 * placement orientation, ResizeObserver sizing, and click-through hit-testing.
 */

const rootEl = document.getElementById('bubble-root');
const thoughtBubbleEl = document.getElementById('thought-bubble');
const thoughtTextEl = document.getElementById('thought-text');
const bubbleEl = document.getElementById('bubble');
const bubbleCloseBtn = document.getElementById('bubble-close');
const bubbleTextEl = document.getElementById('bubble-text');
const bubbleActionsEl = document.getElementById('bubble-actions');

const SIDE_CLASSES = ['side-above', 'side-below', 'side-left', 'side-right'];
const TAIL_CLASSES = ['tail-bottom', 'tail-top', 'tail-right', 'tail-left'];
const MOOD_CLASSES = ['mood-angry', 'mood-gold', 'mood-thinking'];

let bubbleTimer = null;
let thoughtTimer = null;
let typewriterTimer = null;
let isHoveringBubble = false;
let isIgnoringMouse = true;
let measureRafId = null;
let measureTimerId = null;
let lastMeasured = { width: -1, height: -1, visible: null };

function setMouseIgnore(ignore) {
  const next = Boolean(ignore);
  if (isIgnoringMouse === next) return;
  isIgnoringMouse = next;
  window.petAPI?.setBubbleIgnoreMouse?.(next);
}

function updateBubbleTailOffsets() {
  if (bubbleEl.classList.contains('hidden')) return;
  rootEl.style.setProperty('--bubble-offset-x', `${bubbleEl.offsetLeft}px`);
  rootEl.style.setProperty('--bubble-offset-y', `${bubbleEl.offsetTop}px`);
}

function measureAndReport() {
  if (measureRafId !== null) {
    window.cancelAnimationFrame(measureRafId);
    measureRafId = null;
  }
  if (measureTimerId !== null) {
    clearTimeout(measureTimerId);
    measureTimerId = null;
  }
  updateBubbleTailOffsets();

  const rect = rootEl.getBoundingClientRect();
  const visible = !bubbleEl.classList.contains('hidden') || !thoughtBubbleEl.classList.contains('hidden');
  const width = Math.ceil(rect.width);
  const height = Math.ceil(rect.height);

  if (
    width === lastMeasured.width &&
    height === lastMeasured.height &&
    visible === lastMeasured.visible
  ) {
    return;
  }

  lastMeasured = { width, height, visible };
  window.petAPI?.bubbleResize?.({ width, height, visible });
}

function scheduleMeasure() {
  if (!lastMeasured.visible || document.hidden) {
    if (measureTimerId === null) {
      measureTimerId = setTimeout(measureAndReport, 0);
    }
    return;
  }
  if (measureRafId !== null) return;
  measureRafId = window.requestAnimationFrame(measureAndReport);
}

function hideThought() {
  if (thoughtTimer) {
    clearTimeout(thoughtTimer);
    thoughtTimer = null;
  }
  thoughtBubbleEl.classList.add('hidden');
  scheduleMeasure();
}

function showThought(msg = {}) {
  const text = typeof msg.text === 'string' ? msg.text : '';
  const duration = typeof msg.duration === 'number' ? msg.duration : 4200;
  if (!text) {
    hideThought();
    return;
  }

  thoughtTextEl.textContent = text;
  thoughtBubbleEl.classList.remove('hidden');
  if (thoughtTimer) {
    clearTimeout(thoughtTimer);
    thoughtTimer = null;
  }
  if (duration > 0) {
    thoughtTimer = setTimeout(() => {
      hideThought();
    }, duration);
  }
  scheduleMeasure();
}

function hideBubble() {
  if (typewriterTimer) {
    clearInterval(typewriterTimer);
    typewriterTimer = null;
  }
  if (bubbleTimer) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
  isHoveringBubble = false;
  bubbleEl.classList.add('hidden');
  bubbleActionsEl.classList.add('hidden');
  setMouseIgnore(true);
  scheduleMeasure();
}

function scheduleBubbleHide(duration) {
  if (bubbleTimer) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
  if (duration <= 0) return;
  bubbleTimer = setTimeout(() => {
    if (isHoveringBubble) {
      scheduleBubbleHide(2500);
      return;
    }
    hideBubble();
  }, duration);
}

function showBubble(msg = {}) {
  const text = String(msg.text ?? '');
  const duration = typeof msg.duration === 'number' ? msg.duration : 8500;
  const mood = typeof msg.mood === 'string' ? msg.mood : '';
  const typewriter = msg.typewriter !== false;
  const actions = Array.isArray(msg.actions) ? msg.actions : null;

  if (typewriterTimer) {
    clearInterval(typewriterTimer);
    typewriterTimer = null;
  }
  if (bubbleTimer) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }

  bubbleEl.classList.remove('hidden', ...MOOD_CLASSES);
  if (mood) {
    bubbleEl.classList.add(`mood-${mood}`);
  }

  bubbleActionsEl.innerHTML = '';
  if (actions && actions.length > 0) {
    bubbleActionsEl.classList.remove('hidden');
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.className = `bubble-btn${act.secondary ? ' secondary' : ''}`;
      btn.textContent = act.label;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.petAPI?.bubbleAction?.(act.id);
      });
      bubbleActionsEl.appendChild(btn);
    }
  } else {
    bubbleActionsEl.classList.add('hidden');
  }

  if (typewriter && text.length > 4) {
    bubbleTextEl.textContent = '';
    let idx = 0;
    const stepMs = text.length > 90 ? 15 : 26;
    scheduleMeasure();
    typewriterTimer = setInterval(() => {
      idx += text.length > 120 ? 2 : 1;
      bubbleTextEl.textContent = text.slice(0, idx);
      bubbleTextEl.scrollTop = bubbleTextEl.scrollHeight;
      scheduleMeasure();
      if (idx >= text.length) {
        clearInterval(typewriterTimer);
        typewriterTimer = null;
        scheduleBubbleHide(duration);
      }
    }, stepMs);
  } else {
    bubbleTextEl.textContent = text;
    scheduleMeasure();
    scheduleBubbleHide(duration);
  }
}

function applyPlacement(p) {
  if (!p) return;
  if (p.side) {
    rootEl.classList.remove(...SIDE_CLASSES);
    rootEl.classList.add(`side-${p.side}`);
  }
  if (p.tailSide) {
    rootEl.classList.remove(...TAIL_CLASSES);
    rootEl.classList.add(`tail-${p.tailSide}`);
  }
  if (typeof p.tailOffsetPx === 'number' && Number.isFinite(p.tailOffsetPx)) {
    rootEl.style.setProperty('--tail-offset', `${p.tailOffsetPx}px`);
  }
  updateBubbleTailOffsets();
}

bubbleCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  hideBubble();
  window.petAPI?.bubbleAction?.('dismiss');
});

bubbleEl.addEventListener('mouseenter', () => {
  isHoveringBubble = true;
});

bubbleEl.addEventListener('mouseleave', () => {
  isHoveringBubble = false;
});

window.addEventListener('mousemove', (e) => {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const onInteractive = Boolean(el && el.closest('.interactive:not(.hidden)'));
  setMouseIgnore(!onInteractive);
});

window.addEventListener('mouseleave', () => {
  isHoveringBubble = false;
  setMouseIgnore(true);
});

if (typeof ResizeObserver === 'function') {
  const resizeObserver = new ResizeObserver(() => {
    scheduleMeasure();
  });
  resizeObserver.observe(rootEl);
}

window.petAPI?.onBubbleRender?.((msg) => {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case 'show':
      showBubble(msg);
      break;
    case 'hide':
      hideBubble();
      break;
    case 'thought':
      showThought(msg);
      break;
    case 'hide-thought':
      hideThought();
      break;
    case 'clear-all':
      hideBubble();
      hideThought();
      break;
  }
});

window.petAPI?.onBubblePlacement?.((placement) => {
  applyPlacement(placement);
});

// Default to click-through on initial load.
window.petAPI?.setBubbleIgnoreMouse?.(true);

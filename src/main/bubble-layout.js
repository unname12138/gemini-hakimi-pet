/**
 * Pure placement calculator for the companion speech bubble window (`bubbleWin`).
 * Ensures speech bubbles & inner thoughts never clip outside `workArea` or overlap `petBounds`.
 */

function clamp(val, min, max) {
  const safeMax = Math.max(min, max);
  return Math.min(Math.max(val, min), safeMax);
}

/**
 * Compute optimal screen placement for `bubbleWin` around `petBounds`.
 *
 * @param {object} params
 * @param {{ x: number, y: number, width: number, height: number }} params.petBounds
 * @param {{ x: number, y: number, width: number, height: number }} params.workArea
 * @param {{ width: number, height: number }} params.bubbleSize
 * @param {'motion'|'big'} [params.form='motion']
 * @returns {{ x: number, y: number, width: number, height: number, side: 'above'|'below'|'left'|'right', tailSide: 'bottom'|'top'|'right'|'left', tailOffsetPx: number }}
 */
function computeBubblePlacement({ petBounds, workArea, bubbleSize, form = 'motion' }) {
  const margin = 8;
  const gap = 6;

  const rawW = Number(bubbleSize?.width) || 160;
  const rawH = Number(bubbleSize?.height) || 48;

  const bw = Math.min(
    Math.max(160, Math.ceil(rawW)),
    Math.max(180, workArea.width - margin * 2)
  );
  const bh = Math.min(
    Math.max(48, Math.ceil(rawH)),
    Math.max(100, workArea.height - margin * 2)
  );

  const minX = workArea.x + margin;
  const maxX = workArea.x + workArea.width - bw - margin;
  const minY = workArea.y + margin;
  const maxY = workArea.y + workArea.height - bh - margin;

  const petCenterX = petBounds.x + petBounds.width / 2;
  const catFaceY = petBounds.y + Math.round(petBounds.height * (form === 'big' ? 0.25 : 0.35));

  const spaceAbove = petBounds.y - workArea.y - margin;
  const spaceBelow = (workArea.y + workArea.height) - (petBounds.y + petBounds.height) - margin;
  const spaceLeft = petBounds.x - workArea.x - margin;
  const spaceRight = (workArea.x + workArea.width) - (petBounds.x + petBounds.width) - margin;

  if (spaceAbove >= bh + gap) {
    const x = Math.round(clamp(petCenterX - bw / 2, minX, maxX));
    const y = Math.round(petBounds.y - bh - gap);
    return {
      x,
      y,
      width: bw,
      height: bh,
      side: 'above',
      tailSide: 'bottom',
      tailOffsetPx: clamp(Math.round(petCenterX - x), 26, bw - 26)
    };
  }

  if (spaceBelow >= bh + gap) {
    const x = Math.round(clamp(petCenterX - bw / 2, minX, maxX));
    const y = Math.round(petBounds.y + petBounds.height + gap);
    return {
      x,
      y,
      width: bw,
      height: bh,
      side: 'below',
      tailSide: 'top',
      tailOffsetPx: clamp(Math.round(petCenterX - x), 26, bw - 26)
    };
  }

  if (Math.max(spaceLeft, spaceRight) >= bw + gap) {
    const side = spaceLeft >= spaceRight ? 'left' : 'right';
    const rawSideX = side === 'left'
      ? petBounds.x - bw - gap
      : petBounds.x + petBounds.width + gap;
    const x = Math.round(clamp(rawSideX, minX, maxX));
    const y = Math.round(clamp(catFaceY - bh / 2, minY, maxY));
    return {
      x,
      y,
      width: bw,
      height: bh,
      side,
      tailSide: side === 'left' ? 'right' : 'left',
      tailOffsetPx: clamp(Math.round(catFaceY - y), 24, bh - 24)
    };
  }

  // Fallback for tiny viewports: pick side with largest available room, then clamp strictly inside workArea.
  const candidates = [
    { side: 'above', space: spaceAbove },
    { side: 'below', space: spaceBelow },
    { side: 'left', space: spaceLeft },
    { side: 'right', space: spaceRight }
  ];
  candidates.sort((a, b) => b.space - a.space);
  const bestSide = candidates[0].side;

  let prefX;
  let prefY;
  let tailSide;
  if (bestSide === 'above') {
    prefX = petCenterX - bw / 2;
    prefY = petBounds.y - bh - gap;
    tailSide = 'bottom';
  } else if (bestSide === 'below') {
    prefX = petCenterX - bw / 2;
    prefY = petBounds.y + petBounds.height + gap;
    tailSide = 'top';
  } else if (bestSide === 'left') {
    prefX = petBounds.x - bw - gap;
    prefY = catFaceY - bh / 2;
    tailSide = 'right';
  } else {
    prefX = petBounds.x + petBounds.width + gap;
    prefY = catFaceY - bh / 2;
    tailSide = 'left';
  }

  const x = Math.round(clamp(prefX, minX, maxX));
  const y = Math.round(clamp(prefY, minY, maxY));
  const tailOffsetPx = (bestSide === 'above' || bestSide === 'below')
    ? clamp(Math.round(petCenterX - x), 24, bw - 24)
    : clamp(Math.round(catFaceY - y), 24, bh - 24);

  return {
    x,
    y,
    width: bw,
    height: bh,
    side: bestSide,
    tailSide,
    tailOffsetPx
  };
}

module.exports = {
  computeBubblePlacement
};

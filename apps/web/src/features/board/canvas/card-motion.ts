import { MOTION } from '@moodynote/ui';

const FULL_TRAVEL_PX = 200;

let isHushed = false;

const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// A style-sheet animation would replace the card's own transform, so these are added to it.
const canAddToTransform = (): boolean =>
  typeof KeyframeEffect !== 'undefined' && 'composite' in KeyframeEffect.prototype;

const travelRatio = (node: HTMLElement): number =>
  Math.min(1, FULL_TRAVEL_PX / Math.max(node.offsetWidth, node.offsetHeight, 1));

const springIn = (node: HTMLElement, delay: number): void => {
  const { duration, easing, scale, turn, fade } = MOTION.cardIn;
  const ratio = travelRatio(node);
  if (canAddToTransform()) {
    node.animate(
      [
        {
          transform: `scale(${String(1 - (1 - scale) * ratio)}) rotate(${String(turn * ratio)}deg)`,
        },
        { transform: 'scale(1) rotate(0deg)' },
      ],
      { duration, easing, delay, fill: 'backwards', composite: 'add' },
    );
  }
  node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade, delay, fill: 'backwards' });
};

const fadeIn = (node: HTMLElement): void => {
  const { duration, easing } = MOTION.fade;
  node.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing });
};

const removeWhenFaded = (ghost: HTMLElement, fadeAnimation: Animation): void => {
  const remove = () => ghost.remove();
  fadeAnimation.finished.then(remove, remove);
};

const dropOut = (ghost: HTMLElement): void => {
  const { duration, easing, scale, turn, drop } = MOTION.cardOut;
  const ratio = travelRatio(ghost);
  if (canAddToTransform()) {
    ghost.animate(
      [
        { transform: 'scale(1) rotate(0deg) translateY(0px)' },
        {
          transform: `scale(${String(1 - (1 - scale) * ratio)}) rotate(${String(turn * ratio)}deg) translateY(${String(drop * ratio)}px)`,
        },
      ],
      { duration, easing, fill: 'forwards', composite: 'add' },
    );
  }
  removeWhenFaded(
    ghost,
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing, fill: 'forwards' }),
  );
};

const fadeOut = (ghost: HTMLElement): void => {
  const { duration, easing } = MOTION.fade;
  removeWhenFaded(
    ghost,
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing, fill: 'forwards' }),
  );
};

let arrivingCards = new Set<HTMLElement>();
let leavingCards: { ghost: HTMLElement; card: HTMLElement }[] = [];
let isSettleQueued = false;

const settle = (): void => {
  isSettleQueued = false;
  const arrivedCards = [...arrivingCards].filter((card) => card.isConnected);
  const leftCards = leavingCards;
  arrivingCards = new Set();
  leavingCards = [];

  // React in development mounts a card twice: a card still on the page never left.
  const goneCards = leftCards.filter(({ ghost, card }) => {
    if (!card.isConnected) return true;
    ghost.remove();
    return false;
  });

  const isMotionReduced = prefersReducedMotion();
  const wasHushed = isHushed;
  isHushed = false;

  if (isMotionReduced || wasHushed) {
    for (const { ghost } of goneCards) ghost.remove();
  } else if (goneCards.length > MOTION.cardCrowdThreshold) {
    goneCards.forEach(({ ghost }) => fadeOut(ghost));
  } else {
    goneCards.forEach(({ ghost }) => dropOut(ghost));
  }

  if (isMotionReduced) return;
  if (wasHushed || arrivedCards.length > MOTION.cardCrowdThreshold) {
    arrivedCards.forEach(fadeIn);
  } else {
    arrivedCards.forEach((card, index) => springIn(card, index * MOTION.cardStagger));
  }
};

const settleSoon = (): void => {
  if (isSettleQueued) return;
  isSettleQueued = true;
  queueMicrotask(settle);
};

export const hushCards = (): void => {
  isHushed = true;
  settleSoon();
};

export const cardArrives = (card: HTMLElement): void => {
  arrivingCards.add(card);
  settleSoon();
};

// Must be called while the card is still on the page, to be copied.
export const cardLeaves = (card: HTMLElement): void => {
  const parent = card.parentNode;
  if (parent === null) return;

  const ghost = card.cloneNode(true) as HTMLElement;
  for (const name of ghost.getAttributeNames()) {
    if (name.startsWith('data-')) ghost.removeAttribute(name);
  }
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.style.pointerEvents = 'none';
  ghost.style.outlineStyle = 'none';
  ghost.style.boxShadow = 'var(--shadow-resting)';
  parent.insertBefore(ghost, card);

  leavingCards.push({ ghost, card });
  settleSoon();
};

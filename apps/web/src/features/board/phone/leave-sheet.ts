import { flushSync } from 'react-dom';

/** Closes a sheet before what it offers runs, so that the note or the panel it opens keeps the focus. */
export const leaveSheet = (close: () => void): void => {
  flushSync(close);
  // Handed back by the sheet to the button that opened it, which the next Space would press.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
};

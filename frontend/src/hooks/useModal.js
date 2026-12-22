import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Open modals, oldest first. Only the last one reacts to keys, so Escape in a confirmation opened from the "More"
// sheet closes the confirmation and not both.
const stack = [];
let overflowBefore = '';

/**
 * Keyboard and scroll behaviour of a modal: focus moves in, Tab stays inside, Escape calls `onEscape`, the page behind
 * does not scroll, and focus returns to where it was. `ref` is the dialog element, `initialFocus` an optional ref.
 */
export function useModal(ref, { open, onEscape, initialFocus }) {
  const latest = useRef(onEscape);
  useEffect(() => {
    latest.current = onEscape;
  });

  useEffect(() => {
    if (!open) return undefined;
    const token = {};
    const previous = document.activeElement;
    if (stack.length === 0) {
      overflowBefore = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    stack.push(token);
    (initialFocus?.current || ref.current?.querySelector(FOCUSABLE))?.focus();

    const onKeyDown = (event) => {
      if (stack[stack.length - 1] !== token) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        latest.current?.();
        return;
      }
      if (event.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const inside = ref.current.contains(document.activeElement);
      const edge = event.shiftKey ? items[0] : items[items.length - 1];
      if (!inside || document.activeElement === edge) {
        event.preventDefault();
        (event.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      stack.splice(stack.indexOf(token), 1);
      if (stack.length === 0) document.body.style.overflow = overflowBefore;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open, ref, initialFocus]);
}

/**
 * Browsers change a focused number field when the mouse wheel or touchpad scrolls over it, so a fee typed as 7500 could
 * be saved as 7499. Letting go of the field first means scrolling only scrolls. One listener covers every number field.
 */
export function stopNumberScroll(doc = document) {
  doc.addEventListener(
    'wheel',
    (event) => {
      const el = event.target;
      if (el === doc.activeElement && el.tagName === 'INPUT' && el.type === 'number') el.blur();
    },
    { passive: true, capture: true },
  );
}

import { afterEach, describe, expect, it } from 'vitest';
import { stopNumberScroll } from './numberScroll';

stopNumberScroll();
const focused = (type) => {
  const el = Object.assign(document.createElement('input'), { type });
  document.body.append(el);
  el.focus();
  return el;
};
const scrollOver = (el) => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100 }));
afterEach(() => { document.body.innerHTML = ''; });

describe('stopNumberScroll', () => {
  it('scrolling over a focused number field lets go of it, even where the page stops the event', () => {
    const el = focused('number');
    el.addEventListener('wheel', (e) => e.stopPropagation());
    scrollOver(el);
    expect(document.activeElement).not.toBe(el);
  });

  it('leaves text fields, and a number field that is not under the mouse, alone', () => {
    const text = focused('text');
    scrollOver(text);
    expect(document.activeElement).toBe(text);
    const number = focused('number');
    scrollOver(document.body);
    expect(document.activeElement).toBe(number);
  });
});

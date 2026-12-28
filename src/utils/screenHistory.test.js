import { beforeEach, describe, expect, it, vi } from 'vitest';
import { goToAddress } from './screenHistory';

const to = (view, subTab) => (url) => { url.searchParams.set('view', view); if (subTab) url.searchParams.set('subTab', subTab); };
/** Runs `fn` inside a real click, as a button's handler does. */
const click = (fn) => {
  const button = document.createElement('button');
  button.addEventListener('click', fn);
  document.body.append(button);
  button.click();
  button.remove();
};
let push;
beforeEach(() => {
  window.history.replaceState({}, '', '/?view=dashboard');
  push = vi.spyOn(window.history, 'pushState');
  push.mockClear();
});

describe('goToAddress', () => {
  it('a click makes one step, even when it sets the tab and then the screen', () => {
    click(() => { goToAddress(to('dashboard', 'payments')); goToAddress(to('fees_payments', 'payments')); });
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('?view=fees_payments&subTab=payments');
    click(() => goToAddress(to('enquiries')));
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('a change the app makes by itself, or a click on the open screen, makes no step', () => {
    goToAddress(to('programs', 'batches'));
    expect(window.location.search).toBe('?view=programs&subTab=batches');
    click(() => goToAddress(to('programs', 'batches')));
    expect(push).not.toHaveBeenCalled();
  });

  it('names the first screen before leaving it, so Back can return to it', () => {
    window.history.replaceState({}, '', '/');
    const replace = vi.spyOn(window.history, 'replaceState');
    click(() => goToAddress(to('enquiries'), 'dashboard'));
    expect(replace.mock.calls[0][2].search).toBe('?view=dashboard');
    expect(window.location.search).toBe('?view=enquiries');
  });
});

// A failed action must not show the success tick.
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ToastContainer from './ToastContainer';

const crm = vi.hoisted(() => ({ toasts: [] }));
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ toasts: crm.toasts, removeToast: vi.fn() }) }));

const iconOf = (type) => {
  crm.toasts = [{ id: type, type, message: 'x' }];
  const { container } = render(<ToastContainer />);
  const name = container.querySelector('svg').getAttribute('class');
  cleanup();
  return name;
};

afterEach(cleanup);

describe('ToastContainer', () => {
  it('uses the tick only for success', () => {
    const tick = iconOf('success');
    expect(iconOf('error')).not.toBe(tick);
    expect(iconOf('warning')).not.toBe(tick);
    expect(iconOf('info')).not.toBe(tick);
  });
});

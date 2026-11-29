import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import AuthProvider from '../../src/auth/AuthProvider.jsx';
import { useAuth } from '../../src/auth/useAuth.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function SessionProbe() {
  const { role, invalidateSession } = useAuth();

  return (
    <>
      <output>{role ?? 'Anonymous'}</output>
      <button type="button" onClick={invalidateSession}>
        Invalidate session
      </button>
    </>
  );
}

test('starts anonymous without a controlled role', () => {
  render(
    <AuthProvider>
      <SessionProbe />
    </AuthProvider>,
  );

  expect(screen.getByRole('status').textContent).toBe('Anonymous');
});

test.each(['Employee', 'Owner'])(
  'accepts %s and clears its session on invalidation',
  (initialRole) => {
    const writeStorage = vi.spyOn(
      document.defaultView.Storage.prototype,
      'setItem',
    );
    const { rerender, unmount } = render(
      <AuthProvider initialRole={initialRole}>
        <SessionProbe />
      </AuthProvider>,
    );

    expect(screen.getByRole('status').textContent).toBe(initialRole);
    fireEvent.click(screen.getByRole('button', { name: 'Invalidate session' }));

    rerender(
      <AuthProvider initialRole={initialRole}>
        <SessionProbe />
      </AuthProvider>,
    );
    expect(screen.getByRole('status').textContent).toBe('Anonymous');

    unmount();
    render(
      <AuthProvider>
        <SessionProbe />
      </AuthProvider>,
    );
    expect(screen.getByRole('status').textContent).toBe('Anonymous');
    expect(writeStorage).not.toHaveBeenCalled();
  },
);

test.each(['Admin', 'owner', '', 1, null])(
  'keeps an unrecognized controlled role (%j) anonymous',
  (initialRole) => {
    render(
      <AuthProvider initialRole={initialRole}>
        <SessionProbe />
      </AuthProvider>,
    );

    expect(screen.getByRole('status').textContent).toBe('Anonymous');
  },
);

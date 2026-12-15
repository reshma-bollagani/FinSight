import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('./api.js', async (orig) => ({ ...(await orig()), api: vi.fn(async () => ({ ok: true })) }));
import { api, session } from './api.js';
import { AccountMenu } from './Nav.jsx';

const view = () => render(<MemoryRouter initialEntries={['/']}><Routes><Route path="*" element={<AccountMenu />} /></Routes></MemoryRouter>);
const signIn = () => session.set({ accessToken: 'a', refreshToken: 'r', user: { id: 1, name: 'Asha Rao', email: 'asha@example.com' } });

describe('AccountMenu (top-right navigation)', () => {
  beforeEach(() => { api.mockClear(); });

  test('signed out: shows Log in only, with no Account, Profile or Log out', () => {
    view();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(screen.queryByText('Account')).not.toBeInTheDocument();
    expect(screen.queryByText(/Log out/)).not.toBeInTheDocument();
  });

  test('signed in: shows the name, and Account, Profile and Log out in the menu, but no Log in', async () => {
    signIn(); const user = userEvent.setup(); view();
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Asha Rao/ }));
    expect(screen.getByRole('menuitem', { name: /Account/ })).toHaveAttribute('href', '/account');
    expect(screen.getByRole('menuitem', { name: /Profile/ })).toHaveAttribute('href', '/profile');
    expect(screen.getByRole('menuitem', { name: /Log out/ })).toBeInTheDocument();
    expect(screen.getByText('asha@example.com')).toBeInTheDocument();
  });

  test('Log out calls the server, clears the session and the menu switches back to Log in', async () => {
    signIn(); const user = userEvent.setup(); view();
    await user.click(screen.getByRole('button', { name: /Asha Rao/ }));
    await user.click(screen.getByRole('menuitem', { name: /Log out/ }));
    expect(api).toHaveBeenCalledWith('/auth/logout', { method: 'POST' });
    await waitFor(() => expect(session.get()).toBeNull());
    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument();
  });

  test('Escape closes the menu, and the name updates when the profile changes', async () => {
    signIn(); const user = userEvent.setup(); view();
    await user.click(screen.getByRole('button', { name: /Asha Rao/ }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    session.set({ ...session.get(), user: { ...session.get().user, name: 'Asha Nair' } });
    expect(await screen.findByRole('button', { name: /Asha Nair/ })).toBeInTheDocument();
  });
});

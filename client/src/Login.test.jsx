import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./api.js', async (orig) => ({ ...(await orig()), api: vi.fn() }));
import { api, session } from './api.js';
import Login from './Login.jsx';

const config = { demo: false, otp: { email: 'demo', phone: 'demo' } };
function setup(url = '/login') {
  api.mockImplementation(async (path, opts) => {
    if (path === '/config') return config;
    if (path === '/auth/otp/send') return { ok: true, mode: 'demo', cooldown: 30, devCode: '123456' };
    if (path === '/auth/otp/verify') return { accessToken: 'a', refreshToken: 'r', user: { id: 1, name: opts.body.name || 'Existing', email: opts.body.target } };
    throw new Error('unexpected ' + JSON.stringify([path, opts]));
  });
  return render(<MemoryRouter initialEntries={[url]}><Login /></MemoryRouter>);
}
const calls = (path) => api.mock.calls.filter(([p]) => p === path);

describe('Login page', () => {
  beforeEach(() => { api.mockReset(); });

  test('log in and create account are separate, and only sign-up asks for a name', async () => {
    const user = userEvent.setup(); setup();
    expect(screen.queryByLabelText('Full name')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Create account' }));
    expect(screen.getByLabelText('Full name')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Log in' }));
    expect(screen.queryByLabelText('Full name')).not.toBeInTheDocument();
  });

  test('the name is mandatory: no code is requested until a valid name is entered', async () => {
    const user = userEvent.setup(); setup('/login?mode=signup');
    await user.type(screen.getByLabelText('Email address'), 'asha@example.com');
    await user.click(screen.getByRole('button', { name: 'Send verification code' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your name');
    expect(calls('/auth/otp/send')).toHaveLength(0);

    await user.type(screen.getByLabelText('Full name'), '12345');
    await user.click(screen.getByRole('button', { name: 'Send verification code' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/can only contain letters/);
    expect(calls('/auth/otp/send')).toHaveLength(0);
  });

  test('there is no optional-name wording anywhere', () => {
    setup('/login?mode=signup');
    expect(screen.queryByText(/optional/i)).not.toBeInTheDocument();
  });

  test('email sign-up: sends the code, shows it in demo mode, then verifies with the name and signs in', async () => {
    const user = userEvent.setup(); setup('/login?mode=signup');
    await user.type(screen.getByLabelText('Full name'), 'Asha Rao');
    await user.type(screen.getByLabelText('Email address'), 'asha@example.com');
    await user.click(screen.getByRole('button', { name: 'Send verification code' }));
    expect(calls('/auth/otp/send')[0][1].body).toEqual({ channel: 'email', target: 'asha@example.com', mode: 'signup' });
    expect(await screen.findByTestId('demo-code')).toHaveTextContent('123456');
    expect(screen.getByRole('button', { name: /Resend in/ })).toBeDisabled();

    await user.type(screen.getByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify and create account' }));
    await waitFor(() => expect(calls('/auth/otp/verify')).toHaveLength(1));
    expect(calls('/auth/otp/verify')[0][1].body).toEqual({ channel: 'email', target: 'asha@example.com', code: '123456', mode: 'signup', name: 'Asha Rao' });
    await waitFor(() => expect(session.get()?.user.name).toBe('Asha Rao'));
  });

  test('mobile login sends channel phone and does not send a name', async () => {
    const user = userEvent.setup(); setup();
    await user.click(screen.getByRole('tab', { name: /Mobile/ }));
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.click(screen.getByRole('button', { name: 'Send verification code' }));
    expect(calls('/auth/otp/send')[0][1].body).toEqual({ channel: 'phone', target: '9876543210', mode: 'login' });
    await user.type(await screen.findByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify and log in' }));
    await waitFor(() => expect(calls('/auth/otp/verify')).toHaveLength(1));
    expect(calls('/auth/otp/verify')[0][1].body).not.toHaveProperty('name');
  });

  test('logging in with an unknown account offers to create one', async () => {
    const user = userEvent.setup(); setup();
    api.mockImplementation(async (path) => {
      if (path === '/config') return config;
      if (path === '/auth/otp/send') return { ok: true, mode: 'demo', cooldown: 30, devCode: '123456' };
      throw Object.assign(new Error('No account found for this email. Create an account first.'), { status: 404, needsSignup: true });
    });
    await user.type(screen.getByLabelText('Email address'), 'ghost@example.com');
    await user.click(screen.getByRole('button', { name: 'Send verification code' }));
    await user.type(await screen.findByLabelText('Verification code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify and log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No account found');
    await user.click(screen.getByRole('button', { name: 'Create an account' }));
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
  });

  test('a server error such as the resend cooldown is shown, not swallowed', async () => {
    const user = userEvent.setup(); setup();
    api.mockImplementation(async (path) => {
      if (path === '/config') return config;
      throw Object.assign(new Error('Please wait 20s before asking for another code'), { status: 429, retryAfter: 20 });
    });
    await user.type(screen.getByLabelText('Email address'), 'a@example.com');
    await user.click(screen.getByRole('button', { name: 'Send verification code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please wait 20s');
  });

  test('shows a clear warning when no email or SMS provider is configured', async () => {
    api.mockImplementation(async (path) => (path === '/config' ? { demo: false, otp: { email: 'off', phone: 'off' } } : {}));
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(await screen.findByText(/verification is not set up on this server/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send verification code' })).toBeDisabled();
  });
});

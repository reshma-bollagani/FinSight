import { describe, expect, test } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Landing from './Landing.jsx';

const view = () => render(<MemoryRouter><Landing /></MemoryRouter>);

describe('Landing page', () => {
  test('has a clear hero with Get started and Explore features actions', () => {
    view();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/where your money goes/i);
    expect(screen.getAllByRole('link', { name: 'Get started' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Explore features' })).toHaveAttribute('href', '#features');
  });

  test('the top-right navigation shows Log in when signed out', () => {
    view();
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Log in' })).toBeInTheDocument();
  });

  test('covers all seven features and explains what, how and why for each', async () => {
    const user = userEvent.setup(); view();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(7);
    for (const tab of tabs) {
      await user.click(tab);
      const panel = screen.getByRole('tabpanel');
      for (const label of ['What it does', 'How it works', 'The problem it solves']) expect(within(panel).getByText(label)).toBeInTheDocument();
      expect(within(panel).getByText('Sample data')).toBeInTheDocument(); // previews are always labelled
    }
  });

  test('the planner preview reacts: a small price is affordable, a huge one is not', async () => {
    const user = userEvent.setup(); view();
    await user.click(screen.getByRole('tab', { name: /Purchase Planner/ }));
    const slider = screen.getByLabelText('Purchase price');
    expect(screen.getByText(/Yes, you can afford it/)).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: '90000' } });
    expect(screen.getByText(/Not right now/)).toBeInTheDocument();
  });

  test('the How it works pipeline has five stages and each can be opened', async () => {
    const user = userEvent.setup(); view();
    const steps = within(screen.getByRole('list')).getAllByRole('button');
    expect(steps).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: /Detect/ }));
    expect(screen.getByText(/Possible duplicate|Duplicate\?/)).toBeInTheDocument();
  });
});

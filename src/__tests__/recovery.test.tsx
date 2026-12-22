// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ErrorBoundary } from '../ui/Recovery';
import { emptyData, newProfile, upsertProfile } from '../profiles/store';

const KEY = 'holdem-trainer.v1';
const good = () => JSON.stringify(upsertProfile(emptyData(), newProfile('Sam', 'adult', 0)));

beforeEach(() => { localStorage.clear(); window.scrollTo = () => {}; });
afterEach(cleanup);

describe('opening a damaged save', () => {
  it('leaves the damaged save alone until the player starts fresh', () => {
    localStorage.setItem(KEY, '{"version":1,"prof');
    render(<App />);
    expect(screen.getByRole('alert').textContent).toMatch(/didn't open/);
    expect(localStorage.getItem(KEY)).toBe('{"version":1,"prof');
    fireEvent.click(screen.getByText('Start fresh'));
    expect(localStorage.getItem(KEY)).toBe('{"version":1,"prof');
    fireEvent.click(screen.getByText('Yes, start with no players'));
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(emptyData());
    expect(localStorage.getItem(`${KEY}.damaged`)).toBe('{"version":1,"prof');
  });
  it('brings back the last good copy and says so', () => {
    localStorage.setItem(KEY, good());
    render(<App />); cleanup();
    localStorage.setItem(KEY, good().slice(0, 100));
    render(<App />);
    expect(screen.getByRole('status').textContent).toMatch(/last good copy/);
    expect(screen.getAllByText('Sam').length).toBeGreaterThan(0);
  });
  it('opens a player with missing pieces instead of a blank page', () => {
    localStorage.setItem(KEY, '{"version":1,"profiles":[{"id":"x","name":"Sam"}]}');
    render(<App />);
    fireEvent.click(screen.getAllByText('Sam')[0]);
    expect(screen.getByText('Switch player')).toBeTruthy();
  });
  it('warns when the browser will not save', () => {
    localStorage.setItem(KEY, good());
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    render(<App />);
    expect(screen.getByRole('alert').textContent).toMatch(/isn't saving/);
    spy.mockRestore();
  });
});

it('a crash shows a way out, not a blank page', () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => { throw new Error('boom'); };
  act(() => { render(<ErrorBoundary><Broken /></ErrorBoundary>); });
  expect(screen.getByText('Reload')).toBeTruthy();
  quiet.mockRestore();
});

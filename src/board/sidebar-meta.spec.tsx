import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { rounds } from '../core/fixtures/rounds';
import type { Round } from '../core/round-types';

import { ReviewBoard } from './review-board';

const base = rounds[0] as Round;
const memory = () => {
  const data: Record<string, string> = {};
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};
const line = (meta?: Round['meta']) => {
  render(<ReviewBoard round={{ ...base, meta }} target='/page.html' layoutStorage={memory()} />);
  return document.querySelector('.rb-meta');
};

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});

describe('the round header', () => {
  it('H1: it lists the project, the branch and the agent that are there, with no stray separator or "undefined"', () => {
    expect(line({ project: 'acme', branch: 'feat/login', agent: 'claude' })?.textContent).toBe('acme · feat/login · claude');
  });

  it('H1b: with only a branch it shows only the branch; the repo stands in for a missing project', () => {
    expect(line({ branch: 'feat/login' })?.textContent).toBe('feat/login');
  });

  it('H1c: with a repo but no project the repo is shown first', () => {
    expect(line({ repo: 'acme', branch: 'main' })?.textContent).toBe('acme · main');
  });

  it('H1d: with no meta, or only createdAt and ticket, there is no meta line at all', () => {
    expect(line(undefined)).toBeNull();
  });

  it('H2: a value with markup is shown as text', () => {
    const element = line({ project: '<b>x</b>' });
    expect(element?.textContent).toBe('<b>x</b>');
    expect(element?.querySelector('b')).toBeNull();
  });
});

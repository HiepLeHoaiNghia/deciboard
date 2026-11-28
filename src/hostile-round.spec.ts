import { describe, expect, it } from 'vitest';

import { item, option, roundOf } from './core/lint-test-rounds';
import { validateRound } from './core/round-validate';
import { fixtureComplete, fixtureRound } from './export/fixtures';
import { renderMarkdown } from './export/markdown';
import { buildRecord } from './export/record';
import { renderSvgString } from './render/svg-elements';

// A round is written by an agent, and an agent can be steered by text it read: nothing in a round may become markup or a script.

describe('a diagram made of hostile text', () => {
  const svg = (): HTMLElement => {
    const html = renderSvgString({
      width: 400,
      height: 200,
      nodes: [{ id: 'a" onmouseover="alert(1)', label: 'L" onfocus="1', sublabel: "s' onclick='1", typeTag: 'T" onx="1', x: 10, y: 40, width: 160, height: 64 }],
      edges: [{ from: 'a', to: 'b', label: 'e" onmouseover="1', labelX: 5, labelY: 5, pathD: 'M0 0', markerId: 'arrow' }],
      highlightedNodeId: 'L" onfocus="1',
      highlightBadgeText: 'Decision <img src=x onerror=alert(1)> is about this'
    } as unknown as Parameters<typeof renderSvgString>[0]);
    const host = document.createElement('div');
    host.innerHTML = html;
    return host;
  };

  it('H1: no element gets an event handler, no element is added, and the words are shown as text', () => {
    const host = svg();
    const handlers = [...host.querySelectorAll('*')].flatMap((element) => [...element.attributes].map((attribute) => attribute.name)).filter((name) => name.startsWith('on'));
    expect(handlers).toEqual([]);
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(host.querySelector('.deci-node')?.getAttribute('data-node-id')).toBe('a" onmouseover="alert(1)');
  });
});

describe('a preview address that would run script in the board', () => {
  const withUrl = (url: string) => validateRound({ ...roundOf([item('I-1', { options: [option('a', 'A', { preview: { url } }), option('b')] })]) });

  it('H2: javascript:, data: and a scheme hidden by control characters are refused; http, https and a path are accepted', () => {
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x', 'file:///etc/passwd']) {
      expect(withUrl(bad).ok, bad).toBe(false);
    }
    for (const good of ['http://localhost:3000/a', 'https://example.org/', '/page?x=1', 'page.html', '?variant=b']) {
      expect(withUrl(good).ok, good).toBe(true);
    }
  });
});

describe('the Markdown record of an answer with hostile text', () => {
  it('H3: an item id and an answer time cannot start a new line or a heading', () => {
    const round = { ...fixtureRound, items: fixtureRound.items.map((entry, index) => (index === 0 ? { ...entry, id: 'Q-1\n# injected' } : entry)) };
    const answers = { 'Q-1\n# injected': { answer: 'sqs', note: '', timestamp: '2026-11-10T09:00:00.000Z\n# also injected' } };
    const text = renderMarkdown(buildRecord({ round, answers: { ...fixtureComplete, ...answers }, status: 'in-progress' }));
    expect(text.split('\n').filter((entry) => entry.startsWith('# ') && entry !== '# Pick the platform')).toEqual([]);
  });
});

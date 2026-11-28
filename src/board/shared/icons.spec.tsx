import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Icon, ICONS } from './index';

describe('the shared icons', () => {
  it('every icon renders an svg that a screen reader skips', () => {
    for (const path of Object.values(ICONS)) {
      const { container, unmount } = render(<Icon path={path} />);
      const svg = container.querySelector('svg');
      expect(svg).not.toBeNull();
      expect(svg?.getAttribute('aria-hidden')).toBe('true');
      unmount();
    }
  });
});

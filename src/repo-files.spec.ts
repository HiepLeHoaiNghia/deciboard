// @vitest-environment node
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

describe('what a public repository holds', () => {
  it('R1: LICENSE is the MIT license that package.json names, with a holder', () => {
    expect(JSON.parse(read('package.json')).license).toBe('MIT');
    expect(read('LICENSE')).toMatch(/^MIT License\n\nCopyright \(c\) 20\d\d \S/);
  });

  it('R2: the community files exist and the README points at them', () => {
    for (const file of ['CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', '.github/PULL_REQUEST_TEMPLATE.md', '.github/ISSUE_TEMPLATE/bug_report.md', '.github/ISSUE_TEMPLATE/feature_request.md']) expect(existsSync(join(root, file)), file).toBe(true);
    for (const file of ['LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md']) expect(read('README.md'), file).toContain(`(${file})`);
  });

  it('R3: the repository root holds no sample page or round (they live in e2e/fixtures and examples)', () => {
    const stray = readdirSync(root).filter((name) => /\.(html|round\.json)$/.test(name));
    expect(stray).toEqual([]);
  });

  it('R4: the files people read first name no private path or tool of the author', () => {
    for (const file of ['README.md', 'AGENTS.md', 'CONTRIBUTING.md', 'SECURITY.md', '.github/PULL_REQUEST_TEMPLATE.md']) expect(read(file), file).not.toMatch(/\/Users\/|MemoryGrid|hiepleh\.n/);
  });
});

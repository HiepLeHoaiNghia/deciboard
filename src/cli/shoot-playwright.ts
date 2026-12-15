// living-docs-exempt — this repo has no docs/features; docs/page-device.md is updated in the same change. plan-exempt — issue 39
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The few parts of Playwright that `shoot` uses. Deciboard does not depend on Playwright: it is the project's own, found when asked for. */
export type ShootPage = {
  goto: (url: string, options?: { waitUntil?: 'load' | 'networkidle'; timeout?: number }) => Promise<unknown>;
  addScriptTag: (options: { content: string }) => Promise<unknown>;
  evaluate: <Result, Argument>(run: (argument: Argument) => Result | Promise<Result>, argument: Argument) => Promise<Result>;
  waitForTimeout: (ms: number) => Promise<void>;
  screenshot: (options: { path: string }) => Promise<unknown>;
  close: () => Promise<void>;
};
export type ShootBrowser = {
  newContext: (options: Record<string, unknown>) => Promise<{ newPage: () => Promise<ShootPage> }>;
  close: () => Promise<void>;
};
type Engine = { launch: () => Promise<ShootBrowser> };
export type Playwright = {
  devices: Record<string, Record<string, unknown> & { defaultBrowserType?: string }>;
  chromium: Engine;
  webkit: Engine;
  firefox: Engine;
};

/** Playwright as the folder `cwd` finds it (`playwright`, `@playwright/test` or `playwright-core`), or `undefined` when it is not installed there. */
export async function loadPlaywright(cwd: string): Promise<Playwright | undefined> {
  const from = createRequire(join(cwd, 'noop.js'));
  for (const name of ['playwright', '@playwright/test', 'playwright-core']) {
    try {
      const loaded: { default?: Playwright } & Partial<Playwright> = await import(pathToFileURL(from.resolve(name)).href);
      const api = loaded.default ?? loaded;
      if (api.devices && api.chromium) {
        return api as Playwright;
      }
    } catch {
      // not here: try the next name
    }
  }
  return undefined;
}

export const INSTALL_HINT =
  'Pictures from a device need Playwright, which Deciboard does not install. In your project run: npm i -D playwright   and   npx playwright install webkit chromium   (a few hundred MB; run it yourself, Deciboard never downloads it).';

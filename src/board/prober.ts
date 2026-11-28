import type { PanelToPage } from '../core/messages';
import { type ProbeReport, probeReport, selectorsToProbe } from '../core/probe';
import type { Round } from '../core/round-types';
import { inState } from '../core/scope';

/** The page may draw its elements a moment after it says `ready` (a single-page app): the selectors are counted again after these delays. */
const PROBE_AT_MS = [0, 1500, 4000];

type Deps = {
  round: Round;
  target: () => string;
  /** The address the page shows now, or `null` until it says. */
  address: () => string | null;
  send: (message: PanelToPage) => void;
  report: (report: ProbeReport) => void;
};

/**
 * Asks the page how many elements each selector of the round finds (the `target` of an item and the selectors of its operations, for the
 * items that belong to the state the page shows) and reports the selectors that find none. The last answer is the one that counts.
 */
export function createProber({ round, target, address, send, report }: Deps) {
  let timers: ReturnType<typeof setTimeout>[] = [];
  const here = () => round.items.filter((item) => inState(item, target(), address()));
  const ask = () => {
    const selectors = selectorsToProbe(here());
    if (selectors.length > 0) send({ type: 'probe', selectors });
  };
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  return {
    /** Probe now and again a little later; a probe already planned is dropped. */
    request: () => {
      stop();
      timers = PROBE_AT_MS.map((delay) => setTimeout(ask, delay));
    },
    receive: (found: { selector: string; count: number }[]) =>
      report(probeReport(here(), Object.fromEntries(found.map(({ selector, count }) => [selector, count])))),
    stop
  };
}

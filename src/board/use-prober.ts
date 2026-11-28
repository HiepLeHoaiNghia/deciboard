import { type RefObject, useEffect, useRef } from 'react';

import { fromPage } from '../core/messages';
import type { ProbeReport } from '../core/probe';
import type { Round } from '../core/round-types';

import { createProber } from './prober';
import { originOf, sendToPage } from './wire';

type Props = {
  round: Round;
  /** The address of the page under review; with none there is no page to ask. */
  target: string | null | undefined;
  frameRef: RefObject<HTMLIFrameElement | null>;
  /** Called with the selectors that found nothing every time the page answers; the last call is the one that counts. */
  onProbe?: (report: ProbeReport) => void;
};

/**
 * Listens to the page in the frame on its own (the board's own wire is not touched): when the page says `ready`, or arrives at another
 * state, it asks the page how many elements each selector of the round finds, and reports the ones that find none.
 */
export function useProber({ round, target, frameRef, onProbe }: Props): void {
  const report = useRef(onProbe);
  report.current = onProbe;
  useEffect(() => {
    if (!target) return undefined;
    let address: string | null = null;
    const prober = createProber({
      round,
      target: () => target,
      address: () => address,
      send: (message) => sendToPage(frameRef.current, originOf(target), [message]),
      report: (found) => report.current?.(found)
    });
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      const message = fromPage(event.data);
      if (message?.type === 'probed') {
        prober.receive(message.found);
      } else if (message?.type === 'ready' || message?.type === 'navigated' || message?.type === 'stateChanged') {
        address = message.state ?? null;
        prober.request();
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      prober.stop();
    };
  }, [round, target, frameRef]);
}

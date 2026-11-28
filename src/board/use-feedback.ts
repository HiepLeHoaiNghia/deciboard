import { useEffect, useRef, useState } from 'react';

import type { Feedback } from '../core/feedback';
import type { Answers } from '../core/round-types';

export type Requests = {
  list: Feedback[];
  revised: string[];
  paths: { round: string; answers: string };
  onRequest: (item: string, reasons: string[], note: string) => void;
  onWithdraw: (item: string) => void;
};

/**
 * The requests the person made, and the items marked Revised. A request keeps the item's answer. A Revised mark goes when the person
 * answers that item again. Every change is reported to `onChange` (the host saves it with the answers).
 */
export function useFeedback(
  answers: Answers,
  initial: { feedback?: Feedback[]; revised?: string[]; paths?: { round: string; answers: string } },
  onChange?: (feedback: Feedback[], revised: string[]) => void
): Requests {
  const [list, setList] = useState<Feedback[]>(initial.feedback ?? []);
  const [revised, setRevised] = useState<string[]>(initial.revised ?? []);
  const seen = useRef(answers);

  const change = (nextList: Feedback[], nextRevised: string[]) => {
    setList(nextList);
    setRevised(nextRevised);
    onChange?.(nextList, nextRevised);
  };

  useEffect(() => {
    const before = seen.current;
    seen.current = answers;
    const answeredAgain = revised.filter((id) => answers[id]?.answer !== before[id]?.answer);
    if (answeredAgain.length > 0) change(list, revised.filter((id) => !answeredAgain.includes(id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of the answers can answer an item again
  }, [answers]);

  return {
    list,
    revised,
    paths: initial.paths ?? { round: '<round.json>', answers: '<round>.answers.json' },
    onRequest: (item, reasons, note) =>
      change([...list.filter((entry) => entry.item !== item), { item, kind: 'revision', reasons, note, timestamp: new Date().toISOString() }], revised),
    onWithdraw: (item) => change(list.filter((entry) => entry.item !== item), revised)
  };
}

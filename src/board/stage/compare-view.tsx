import { useState } from 'react';

import { compareDiagrams, markersFor } from '../../render/compare';
import { EditorialDiagram } from '../../render/EditorialDiagram';
import { COMPARE_MIN_FIT } from '../../render/fit';

import { useMessages } from '../i18n';

import { useWideStageWhile } from './compare-wide';

import type { StageOption } from './stage-model';

type Props = { options: StageOption[] };

/**
 * The diagrams of two options of the item, side by side. What is only in the second is added (`+`), what is only in the first removed
 * (`−`), what is in both but different changed (`~`): each a coloured badge with its symbol, never only a colour.
 */
export function CompareView({ options }: Props) {
  useWideStageWhile(true);
  const m = useMessages();
  const legend = [m.legendAdded, m.legendRemoved, m.legendChanged];
  const drawn = options.filter((option): option is StageOption & { diagram: string } => Boolean(option.diagram));
  const [a, setA] = useState(drawn[0]?.value ?? '');
  const [b, setB] = useState(drawn[1]?.value ?? '');
  const left = drawn.find((option) => option.value === a);
  const right = drawn.find((option) => option.value === b);
  if (!left || !right) return null;
  const result = compareDiagrams(left.diagram, right.diagram);

  const choice = (label: string, value: string, set: (next: string) => void) => (
    <label className='rb-compare-pick'>
      <span>{label}</span>
      <select value={value} onChange={(event) => set(event.currentTarget.value)}>
        {drawn.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className='rb-compare'>
      <div className='rb-compare-head'>
        {choice(m.optionA, a, setA)}
        {choice(m.optionB, b, setB)}
        <p className='rb-compare-sum' role='status'>
          {!result.ok
            ? m.cannotCompare(result.error)
            : result.counts.added + result.counts.removed + result.counts.changed === 0
              ? m.noDifference
              : m.diffCounts(result.counts.added, result.counts.removed, result.counts.changed)}
        </p>
        <ul className='rb-compare-legend' aria-label={m.marksLabel}>
          {legend.map((entry) => (
            <li key={entry}>{entry}</li>
          ))}
        </ul>
      </div>
      <div className='rb-compare-pair' data-diagrams=''>
        <EditorialDiagram dsl={left.diagram} markers={result.ok ? markersFor(result, 'a') : undefined} minFit={COMPARE_MIN_FIT} />
        <EditorialDiagram dsl={right.diagram} markers={result.ok ? markersFor(result, 'b') : undefined} minFit={COMPARE_MIN_FIT} />
      </div>
    </div>
  );
}

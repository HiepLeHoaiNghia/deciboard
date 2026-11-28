import { useState } from 'react';

import { useMessages } from '../i18n';

import type { StageOption } from './stage-model';

type Props = { options: StageOption[] };

/**
 * The pages (`preview.url`) of two options of the item, side by side, each under the label of its option, so a person compares mocks
 * without flipping between them and remembering the other. The pages are shown as they are: there is no page script in them.
 */
export function MockCompare({ options }: Props) {
  const m = useMessages();
  const shown = options.filter((option): option is StageOption & { previewUrl: string } => Boolean(option.previewUrl));
  const [a, setA] = useState(shown[0]?.value ?? '');
  const [b, setB] = useState(shown[1]?.value ?? '');
  const sides = [shown.find((option) => option.value === a), shown.find((option) => option.value === b)];
  if (!sides[0] || !sides[1]) return null;

  const choice = (label: string, value: string, set: (next: string) => void) => (
    <label className='rb-compare-pick'>
      <span>{label}</span>
      <select value={value} onChange={(event) => set(event.currentTarget.value)}>
        {shown.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className='rb-compare'>
      <div className='rb-compare-head' style={{ padding: '0 32px 8px' }}>
        {choice(m.optionA, a, setA)}
        {choice(m.optionB, b, setB)}
      </div>
      <div className='rb-compare-pair'>
        {sides.map((side) =>
          side ? (
            <div key={side.value} className='rb-mock' data-option={side.value}>
              <b>{side.label}</b>
              <iframe title={m.mockOfOption(side.label)} src={side.previewUrl} />
            </div>
          ) : null
        )}
      </div>
    </div>
  );
}

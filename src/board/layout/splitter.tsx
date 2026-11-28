import { useMessages } from '../i18n';
import { MIN_WIDTH } from './layout';

type Props = {
  width: number;
  max: number;
  onKey: (key: string) => boolean;
  onDrag: (clientX: number) => void;
  onDragging: (dragging: boolean) => void;
};

export function Splitter({ width, max, onKey, onDrag, onDragging }: Props) {
  const m = useMessages();
  return (
    <div
      className='rb-split'
      role='separator'
      aria-orientation='vertical'
      aria-label={m.resizeLabel}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={m.sidebarWide(width)}
      title={m.resizeTitle}
      tabIndex={0}
      onKeyDown={(event) => {
        if (onKey(event.key)) {
          event.preventDefault();
        }
      }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        onDragging(true);
        event.preventDefault();
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
          onDrag(event.clientX);
        }
      }}
      onPointerUp={() => onDragging(false)}
      onPointerCancel={() => onDragging(false)}
    />
  );
}

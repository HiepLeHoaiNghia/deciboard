import type { ReviewBoardProps } from './board-props';
import { Board } from './board-view';
import { MessagesProvider } from './i18n';

export type { ReviewBoardProps } from './board-props';

/**
 * The review board: a round of decisions beside the page it is about. Self-contained (React and its own CSS): no Storybook, no UI kit.
 * It composes the units (stage, item rail, sidebar, overview rail, layout) in `board-view.tsx`; the answers, conflicts and export come
 * from the core. The words of the board are those of `round.language`.
 */
export function ReviewBoard(props: ReviewBoardProps) {
  return (
    <MessagesProvider language={props.language ?? props.round.language}>
      <Board {...props} />
    </MessagesProvider>
  );
}

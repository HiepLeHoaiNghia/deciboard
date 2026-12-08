// living-docs-exempt — this repo has no docs/features; the outline is a board feature, described by docs/sharing.md and the README.
import { findAll } from '../core/overlay-measure';

/** The two calls the outline makes to the loop that keeps it on its elements. */
export type Follower = {
  /** Starts looking at the elements every frame (once). */
  start: () => void;
  stop: () => void;
};

/**
 * The outline must stay on its element however the page moves it: a scroll, a resize, a menu that opens, a font that loads, an animation, a
 * layout that reflows. Few of those are events, so while there is an outline the elements are looked at every frame; `onMoved` is called the
 * frame one of them (or the size of the window) is not where it was. Looking is cheap (a few rectangles), and the browser does not run it
 * while the tab is hidden.
 */
export function createFollower(targets: () => string[], onMoved: () => void): Follower {
  let frame = 0;
  let seen = '';

  const signature = (): string => {
    const rects = targets().flatMap((target) =>
      findAll(target).map((element) => {
        const box = element.getBoundingClientRect();
        return [box.left, box.top, box.width, box.height].map((value) => Math.round(value * 2)).join(',');
      })
    );
    return `${window.innerWidth}x${window.innerHeight}|${rects.join(';')}`;
  };

  const tick = () => {
    frame = requestAnimationFrame(tick);
    const next = signature();
    if (next !== seen) {
      seen = next;
      onMoved();
    }
  };

  return {
    start: () => {
      if (frame === 0) {
        seen = signature();
        frame = requestAnimationFrame(tick);
      }
    },
    stop: () => {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

import type { RefObject } from 'react';

import type { Answers, Round } from '../../core/round-types';
import { addressIn } from '../wire';

export type StageConnection = 'waiting' | 'connected' | 'silent';

/** The footer under a page or a picture: whether the page answers, what was just opened, and where it is. */
export type StageStatus = { connection: StageConnection; notice: string; address: string };

/** An option of the item in focus: its diagram and the page it shows (`preview.url`), if it has them, so two options can be compared. */
export type StageOption = { value: string; label: string; diagram?: string; previewUrl?: string };

/** The page under review as a second view of an item that also has a diagram: the same frame the `frame` model draws. */
export type StageMock = { frameRef: RefObject<HTMLIFrameElement | null>; src: string; onLoad: () => void; status: StageStatus };

/** Everything the stage draws, and nothing else: the choice of what to show is made by `stageModelOf`. */
export type StageModel =
  | {
      kind: 'diagram';
      itemId: string;
      options: StageOption[];
      dsl: string;
      /** The page, when there is one: the stage offers it as a Mock tab beside the diagram. */
      mock?: StageMock;
      selectedNodeId?: string;
      highlightedNodeId?: string;
      badgeText?: string;
      onNodeClick: (nodeId: string) => void;
    }
  | { kind: 'picture'; itemId: string; image: string; status?: StageStatus }
  | { kind: 'frame'; frameRef: RefObject<HTMLIFrameElement | null>; src: string; onLoad: () => void; status: StageStatus }
  | { kind: 'empty' };

export type StageInput = {
  round: Round;
  answers: Answers;
  /** The item "Show me" last pressed, or `null`. */
  show: { id: string } | null;
  /** The item the person is working on (the last one they chose an option of, pressed Show me on or stepped to): the stage follows it. Absent: the item of Show me. */
  focus?: string | null;
  /** The address of the page under review; empty or absent: standalone. */
  target: string | null | undefined;
  /** A picture shown instead of the page, from an answer. */
  picture: { itemId: string; image?: string } | null;
  frame: {
    ref: RefObject<HTMLIFrameElement | null>;
    src: string;
    onLoad: () => void;
    connection: StageConnection;
    notice: string;
    /** The address the page says it shows now, or `null` until it says. */
    address: string | null;
  };
  /** A node of the diagram was clicked and matches an option: show the item and choose that option. */
  onChoose: (itemId: string, optionValue: string) => void;
};

/**
 * What the stage shows, in this order: the diagram of the item in focus (the chosen option's own diagram first), a picture from an
 * answer, the page in a frame, or a hint to pick an item.
 */
export function stageModelOf({ round, answers, show, focus, target, picture, frame, onChoose }: StageInput): StageModel {
  const hasTarget = Boolean(target && target.trim().length > 0);
  const activeId = focus ?? show?.id ?? round.items[0]?.id;
  const item = round.items.find((candidate) => candidate.id === activeId) ?? round.items[0];
  const answer = answers[item?.id];
  const chosen = item?.options.find((option) => option.value === answer?.answer);
  const dsl = chosen?.diagram ?? item?.diagram;
  const status: StageStatus | undefined = hasTarget
    ? { connection: frame.connection, notice: frame.notice, address: frame.address ?? (target as string) }
    : undefined;

  if (item && dsl) {
    const shown = show?.id === item.id;
    return {
      kind: 'diagram',
      itemId: item.id,
      options: item.options.map((option) => ({ value: option.value, label: option.label, diagram: option.diagram, previewUrl: option.preview?.url && addressIn(target ?? '', option.preview.url) })),
      dsl,
      mock: status ? { frameRef: frame.ref, src: frame.src, onLoad: frame.onLoad, status } : undefined,
      selectedNodeId: answer?.answer,
      highlightedNodeId: shown && item.target && item.target !== 'none' ? item.target : undefined,
      badgeText: shown ? `Decision ${item.id} is about this` : undefined,
      onNodeClick: (nodeId) => {
        const wanted = nodeId.toLowerCase();
        const match = item.options.find((option) => option.value.toLowerCase() === wanted || option.label.toLowerCase() === wanted);
        if (match) onChoose(item.id, match.value);
      }
    };
  }
  if (picture?.image) {
    return { kind: 'picture', itemId: picture.itemId, image: picture.image, status };
  }
  if (status) {
    return { kind: 'frame', frameRef: frame.ref, src: frame.src, onLoad: frame.onLoad, status };
  }
  return { kind: 'empty' };
}

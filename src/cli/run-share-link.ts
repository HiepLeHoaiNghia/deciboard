// plan: projects/deciboard/plans/share-link (CLI). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { loadRound, RoundRefused } from '../host/round-file';
import { type ShareExpiry, shareState } from '../share/share-store';

import { type Io, refused, type Result } from './io';
import type { ShareLinkParsed } from './share-link-args';

type Args = Exclude<ShareLinkParsed, { kind: 'error' }>;

const expiryText = (expiry: ShareExpiry): string => (expiry.kind === 'days' ? `${expiry.days}d` : expiry.kind);

/**
 * `deciboard share link | list | revoke`: the links to a board, made and stopped without opening one. The person types these, so
 * there is no Allow step (that is for an agent asking through MCP). A link is tied to the round, not to a run: it opens the board
 * whenever one of that round runs with the same `--public-url`.
 */
export async function runShareLink(args: Args, io: Io): Promise<Result> {
  const store = io.shares;
  if (!store) {
    io.err('There is no link store here.\n');
    return { code: 1 };
  }
  try {
    if (args.kind === 'share-revoke') {
      if (store.revoke(args.id)) {
        io.out(`Stopped ${args.id}. It opens nothing now, also for someone who is on the board.\n`);
        return { code: 0 };
      }
      io.err(`No open link with id ${args.id}. "deciboard share list" shows the ones that are open.\n`);
      return { code: 1 };
    }
    if (args.kind === 'share-list') {
      const roundId = args.round ? (await loadRound(args.round)).id : undefined;
      const open = store.list(roundId).filter((record) => shareState(record) === 'active');
      if (open.length === 0) {
        io.out('No open links.\n');
        return { code: 0 };
      }
      io.out(open.map((record) => [record.id, record.roundId, record.access, expiryText(record.expiry), `opened ${record.opened}`, new Date(record.createdAt).toISOString().slice(0, 10)].join('  ')).join('\n') + '\n');
      return { code: 0 };
    }
    const round = await loadRound(args.round);
    const { record, token } = store.create({ roundId: round.id, access: args.access, expiry: args.expiry });
    io.out(`${args.origin}/s/${token}\n`);
    io.err(
      [
        `Link ${record.id} for "${round.title}": ${record.access === 'view' ? 'view only' : 'can answer and submit'}, expires ${expiryText(record.expiry)}.`,
        `It opens the board only while one runs for this round: deciboard open ${args.round} --public-url ${args.origin} --port 4747 (add --target for the page). A named tunnel needs a fixed port to point at; \`ask\` picks a free one each time.`,
        `The address is shown once (only its hash is kept). Stop it with: deciboard share revoke ${record.id}`,
        ''
      ].join('\n')
    );
    return { code: 0 };
  } catch (error) {
    if (error instanceof RoundRefused) return refused(io, error);
    io.err(`${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}

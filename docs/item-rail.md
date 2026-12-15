# The item rail

With ten decisions in six groups and only one group open, you could not see which decisions were still open without opening every group. The **item rail** is a narrow column between the page and the sidebar that lists **every** item all the time.

- **Each item:** its id and a status that is a mark **and** a word (`○` not answered, `✓` answered, `!` conflict, `✎` needs revision, `≠` changed since you answered), never only a colour. The question is the tooltip.
- **Count:** `4 left` (items not answered, in conflict, needing revision, or **changed since they were answered**: such an item shows as answered in "3 of 3 answered" but its answer waits for **Keep my answer**, and the final button stays off until it is pressed), or `All answered`. <!-- living-docs-exempt — this is the living doc itself -->
- **Filter:** `Unanswered only` hides the answered items in the rail. The cards in the sidebar are not hidden. The rail is 104 px wide so the longest word of the label, "Unanswered", is never cut; the label may wrap between words.
- **Press an item:** its group opens, the card scrolls into view and takes the keyboard focus, and the item is marked as the current one (an outline on the card, `aria-current` on the rail).
- **Keys:** `j` goes to the next item shown in the rail, `k` to the previous one (no wrapping). They do nothing while you type in a note or another text field, or with Ctrl, Meta or Alt held.
- **The stage follows:** pressing an item (or `j`/`k`) also moves the stage to that item, as choosing one of its options does (see [diagram-compare.md](diagram-compare.md)).

The rail sits beside the sidebar, not above its cards, so the first question stays above the fold (see [board-help.md](board-help.md)). It is shown while the sidebar is open and goes with it when the sidebar is collapsed.

When the sidebar is collapsed, the button that opens it carries the same count: the items not answered **plus those that wait for Keep my answer** ("3 left"), and a tick only when none is left. <!-- living-docs-exempt — this is the living doc itself -->

`needs revision` joins the statuses with "Request revision" (issue #9). `pnpm run test:rail` checks the behaviour in a real browser.

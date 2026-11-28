// Run after `nx build-page review-board`: node packages/review-board/src/page/page-browser.mjs  (PLAYWRIGHT_BROWSERS_PATH points at the browsers)
import assert from 'node:assert/strict';

import { start } from './page-browser-kit.mjs';
import { runRerender } from './page-browser-rerender.mjs';
import { runShow } from './page-browser-show.mjs';

const ctx = await start();
const { check, send, settle, body, style, order, lefts, frame, shot, lastReply, replies, initial } = ctx;

await check('the page announces ready and leaves one name on window', async () => {
  assert.deepEqual(
    (await replies()).filter((reply) => reply.type === 'ready'),
    [{ type: 'ready', state: '/page.html' }]
  );
  const added = await frame().evaluate(() => {
    const blank = document.createElement('iframe');
    document.documentElement.append(blank);
    const known = new Set(Object.getOwnPropertyNames(blank.contentWindow));
    blank.remove();
    return Object.getOwnPropertyNames(window).filter((name) => !known.has(name) && name !== '__marker');
  });
  assert.deepEqual(added, ['__reviewBoard']);
  const board = await frame().evaluate(() => typeof window.__reviewBoard.version + typeof window.__reviewBoard.destroy);
  assert.equal(board, 'stringfunction');
});

await check('hide, show, setText, setAttr, addClass, removeClass each take effect', async () => {
  await send({
    type: 'applyOps',
    itemId: 'A',
    ops: [
      { op: 'hide', selector: '#panel-text' },
      { op: 'show', selector: '#note, #css' },
      { op: 'setText', selector: '#title', text: 'Work (changed)' },
      { op: 'setAttr', selector: '#run', name: 'data-x', value: '2' },
      { op: 'addClass', selector: '#title', className: 'accent' },
      { op: 'removeClass', selector: '#title', className: 'big' }
    ]
  });
  await settle();
  assert.equal(await style('#panel-text', 'display'), 'none');
  assert.notEqual(await style('#note', 'display'), 'none');
  assert.notEqual(await style('#css', 'display'), 'none');
  assert.equal(await frame().evaluate(() => document.getElementById('title').textContent), 'Work (changed)');
  assert.equal(await frame().evaluate(() => document.getElementById('run').dataset.x), '2');
  assert.equal(await style('#title', 'fontWeight'), '700');
  assert.deepEqual(await lastReply('opsApplied'), { type: 'opsApplied', itemId: 'A', matched: 7, missed: [] });
  await shot('ops-basic');
});

await check('undo (clearOps) restores the exact DOM: attributes, text and order', async () => {
  await send({ type: 'clearOps', itemId: 'A' });
  await settle();
  assert.equal(await body(), initial);
  assert.equal(await style('#panel-text', 'display'), 'block');
  assert.equal(await style('#note', 'display'), 'none');
});

await check('reorder asc/desc moves the matched siblings on screen, then undo restores them', async () => {
  const sort = (dir) => ({
    type: 'applyOps',
    itemId: 'S',
    ops: [{ op: 'reorder', selector: '#list > li[data-n]', by: 'data-n', dir }]
  });
  await send(sort('asc'));
  await settle();
  assert.deepEqual(await order('#list > li'), ['b', 'skip', 'c', 'a']);
  const visual = await lefts('#list > li');
  assert.ok(visual[0] < visual[1] && visual[1] < visual[2] && visual[2] < visual[3]);
  await send(sort('desc'));
  await settle();
  assert.deepEqual(await order('#list > li'), ['a', 'skip', 'c', 'b']);
  await shot('ops-reorder-desc');
  await send({ type: 'clearOps', itemId: 'S' });
  await settle();
  assert.equal(await body(), initial);
});

await check(
  'replaceWith is inert: no script runs, event attributes are dropped; undo gives the node back',
  async () => {
    const html =
      '<div id="made" class="card">Made <b>here</b><script>window.__pwned = 1</script><img src="x:y" onerror="window.__pwned = 2"></div>';
    await send({ type: 'applyOps', itemId: 'R', ops: [{ op: 'replaceWith', selector: '#deep', html }] });
    await settle(400);
    assert.equal(await frame().evaluate(() => typeof window.__pwned), 'undefined');
    assert.equal(await frame().evaluate(() => document.querySelectorAll('#made script, #made [onerror]').length), 0);
    assert.equal(await frame().evaluate(() => document.getElementById('deep')), null);
    await shot('ops-replace');
    await send({ type: 'clearOps', itemId: 'R' });
    await settle();
    assert.equal(await body(), initial);
  }
);

await check('two items on one node: clearing one keeps the other, clearing both restores the page', async () => {
  const on = (itemId, className) => ({
    type: 'applyOps',
    itemId,
    ops: [
      { op: 'hide', selector: '#title' },
      { op: 'addClass', selector: '#title', className }
    ]
  });
  await send(on('one', 'a'));
  await send(on('two', 'b'));
  await send({ type: 'clearOps', itemId: 'one' });
  await settle();
  assert.equal(await style('#title', 'display'), 'none');
  assert.equal(await frame().evaluate(() => document.getElementById('title').className), 'big b');
  await send({ type: 'clearOps', itemId: 'two' });
  await settle();
  assert.equal(await body(), initial);
});

await check('a selector that matches nothing is reported in missed, and the page does not throw', async () => {
  await send({
    type: 'applyOps',
    itemId: 'M',
    ops: [
      { op: 'hide', selector: '#nope' },
      { op: 'hide', selector: '<<bad' },
      { op: 'hide', selector: '#title' }
    ]
  });
  await settle();
  assert.deepEqual(await lastReply('opsApplied'), {
    type: 'opsApplied',
    itemId: 'M',
    matched: 1,
    missed: ['#nope', '<<bad']
  });
  await send({ type: 'clearOps', itemId: 'M' });
  await settle();
  assert.equal(await body(), initial);
});

await runRerender(ctx);
await runShow(ctx);
await ctx.finish();

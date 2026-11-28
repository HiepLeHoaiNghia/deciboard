import assert from 'node:assert/strict';

const near = (a, b) => Math.abs(a - b) <= 1.5;

export async function runShow(ctx) {
  const { check, send, settle, style, frame, page, shot, lastReply, replies, geometry, hit, pageErrors } = ctx;

  await check('Show me outlines the target; the label sits outside it and covers no text', async () => {
    await send({ type: 'show', target: '#panel', label: 'Decision O-5 is about this', pulse: true });
    await settle(300);
    assert.deepEqual(await lastReply('targetsFound'), { type: 'targetsFound', target: '#panel', count: 1 });
    const { target, text, labels, boxes, texts } = await geometry('#panel');
    assert.equal(labels.length, 1);
    assert.deepEqual(texts, ['Decision O-5 is about this']);
    assert.ok(boxes.length >= 1);
    for (const edge of ['l', 't', 'r', 'b']) {
      assert.ok(near(boxes[0][edge], target[edge]), `outline ${edge}`);
    }
    assert.equal(hit(labels[0], target), false, 'label is outside the target');
    assert.ok(text.some((run) => run.inTarget));
    assert.deepEqual(
      text.filter((run) => hit(labels[0], run)),
      [],
      'label covers no text'
    );
    assert.ok(labels[0].l >= 0 && labels[0].t >= 0 && labels[0].r <= 960 && labels[0].b <= 640);
    await shot('show-panel');
  });

  await check('the outline follows the target on scroll and on resize, the label still over no text', async () => {
    await frame().evaluate(() => {
      document.body.style.minHeight = '2400px';
    });
    await send({ type: 'show', target: '#list', label: 'The list', pulse: true });
    await settle(300);
    await frame().evaluate(() => window.scrollBy(0, 120));
    await settle(300);
    const { labels, text, ...first } = await geometry('#list');
    let { target, boxes } = first;
    assert.ok(near(boxes[0].t, target.t) && near(boxes[0].l, target.l), 'after scroll');
    assert.deepEqual(
      text.filter((run) => hit(labels[0], run)),
      []
    );
    await page.evaluate(() => {
      document.getElementById('frame').style.width = '720px';
    });
    await settle(300);
    ({ target, boxes } = await geometry('#list'));
    assert.ok(near(boxes[0].r, target.r), 'after resize');
    await shot('show-after-scroll-resize');
    await page.evaluate(() => {
      document.getElementById('frame').style.width = '960px';
    });
    await frame().evaluate(() => {
      window.scrollTo(0, 0);
      document.body.style.minHeight = '';
    });
  });

  await check('a target the page does not have: targetsFound says 0 and nothing is drawn', async () => {
    await send({ type: 'show', target: '#nowhere', label: 'Nothing', pulse: true });
    await settle(300);
    assert.deepEqual(await lastReply('targetsFound'), { type: 'targetsFound', target: '#nowhere', count: 0 });
    assert.equal(await frame().evaluate(() => document.querySelectorAll('[data-review-layer] b').length), 0);
  });

  await check('clear removes the outlines', async () => {
    await send({ type: 'show', target: '#panel', label: 'Again', pulse: true });
    await settle();
    await send({ type: 'clear' });
    await settle();
    const left = await frame().evaluate(
      () => document.querySelectorAll('[data-review-layer] b, [data-review-layer] div').length
    );
    assert.equal(left, 0);
  });

  await check(
    'tier 2: setEffect reaches the page, effectsSupported lists only the keys something listened to',
    async () => {
      await send({ type: 'setEffect', key: 'density', value: 'compact' });
      await send({ type: 'setEffect', key: 'unheard', value: 'x' });
      await settle();
      assert.equal(await frame().evaluate(() => document.body.classList.contains('compact')), true);
      assert.deepEqual(await lastReply('effectsSupported'), { type: 'effectsSupported', keys: ['density'] });
      await send({ type: 'clear' });
      await settle();
      assert.equal(await frame().evaluate(() => document.body.classList.contains('compact')), false);
    }
  );

  await check(
    'navigate changes the search without a reload: the marker survives and the frame loaded once',
    async () => {
      await send({ type: 'navigate', state: '?view=running&tab=2' });
      await settle();
      assert.equal(await frame().evaluate(() => location.search), '?view=running&tab=2');
      assert.equal(
        await frame().evaluate(() => document.getElementById('state').textContent),
        'state: ?view=running&tab=2'
      );
      assert.equal(await frame().evaluate(() => window.__marker), 'alive');
      assert.equal(await page.evaluate(() => window.loadEvents), 0);
      assert.equal(await frame().evaluate(() => performance.getEntriesByType('navigation').length), 1);
    }
  );

  await check('no reload through the whole run: the marker is still there', async () => {
    assert.equal(await frame().evaluate(() => window.__marker), 'alive');
    assert.equal(await page.evaluate(() => window.loadEvents), 0);
  });

  await check(
    'a foreign message is ignored: from a sibling frame, without the marker, or from the wrong channel',
    async () => {
      await page.evaluate(() => {
        const target = document.getElementById('frame').contentWindow;
        const foreign = document.createElement('iframe');
        document.body.append(foreign);
        const post = foreign.contentWindow.Function('t', 'm', 't.postMessage(m, "*")');
        const hide = { type: 'applyOps', itemId: 'F', ops: [{ op: 'hide', selector: '#title' }] };
        post(target, { source: 'review-board', message: hide });
        target.postMessage({ message: hide }, '*');
        target.postMessage({ source: 'somebody-else', message: hide }, '*');
        target.postMessage({ source: 'review-board-page', message: hide }, '*');
        target.postMessage('applyOps', '*');
      });
      await settle(300);
      assert.equal(await style('#title', 'display'), 'block');
      assert.equal(
        (await replies()).some((reply) => reply.type === 'opsApplied' && reply.itemId === 'F'),
        false
      );
      assert.equal(await frame().evaluate(() => document.getElementById('title').hasAttribute('style')), false);
    }
  );

  await check('the page raised no error', async () => assert.deepEqual(pageErrors, []));

  await check('destroy removes the one global, the ops and the outlines', async () => {
    await send({ type: 'applyOps', itemId: 'D', ops: [{ op: 'hide', selector: '#title' }] });
    await send({ type: 'show', target: '#panel', label: 'x', pulse: true });
    await settle();
    await frame().evaluate(() => window.__reviewBoard.destroy());
    await settle();
    assert.equal(await frame().evaluate(() => '__reviewBoard' in window), false);
    assert.equal(await style('#title', 'display'), 'block');
    assert.equal(await frame().evaluate(() => document.querySelectorAll('[data-review-layer]').length), 0);
  });
}

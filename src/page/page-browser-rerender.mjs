import assert from 'node:assert/strict';

const SEATS = [{ op: 'setText', selector: '#swapme', text: 'Rebind seats' }];

export async function runRerender(ctx) {
  const { check, send, settle, frame, page, body, initial, shot, lastReply, replies, consoleLines } = ctx;
  const text = () => frame().evaluate(() => document.getElementById('swapme')?.textContent);
  const count = (type) => replies().then((all) => all.filter((reply) => reply.type === type).length);

  await check('ready carries the address the page shows', async () => {
    const ready = (await replies()).find((reply) => reply.type === 'ready');
    assert.deepEqual(ready, { type: 'ready', state: '/page.html' });
  });

  await check('a navigate that the page handles is answered navigated and stateChanged, with no reload', async () => {
    const before = await count('stateChanged');
    await send({ type: 'navigate', state: '?view=a' });
    await settle();
    assert.deepEqual(await lastReply('navigated'), { type: 'navigated', state: '/page.html?view=a' });
    assert.deepEqual(await lastReply('stateChanged'), { type: 'stateChanged', state: '/page.html?view=a' });
    assert.equal(await count('stateChanged'), before + 1);
    assert.equal(await frame().evaluate(() => window.__marker), 'alive');
    assert.equal(await page.evaluate(() => window.loadEvents), 0);
    await send({ type: 'navigate', state: '' });
    await settle();
  });

  await check('the back button of the page says stateChanged with the address it went back to', async () => {
    await frame().evaluate(() => {
      history.pushState(null, '', '/page.html?pop=1');
    });
    await frame().evaluate(() => history.back());
    await settle(300);
    assert.deepEqual(await lastReply('stateChanged'), { type: 'stateChanged', state: '/page.html' });
  });

  await check('the effect comes back after the page replaces the node, and undo gives the page back', async () => {
    await send({ type: 'applyOps', itemId: 'O-6', ops: SEATS });
    await settle();
    assert.equal(await text(), 'Rebind seats');
    await frame().locator('#swap').click();
    await settle(300);
    assert.equal(await text(), 'Rebind seats', 'the page rewrote the node and the label is back');
    await shot('page-effect-survives-rerender', 'rb6');
    await frame().locator('#swap').click();
    await settle(300);
    assert.equal(await text(), 'Rebind seats');
    await send({ type: 'clearOps', itemId: 'O-6' });
    await settle();
    assert.equal(await text(), 'Rebind seat');
    assert.equal(await frame().evaluate(() => document.querySelectorAll('#swapme').length), 1);
    assert.equal(await frame().evaluate(() => document.getElementById('swapme').hasAttribute('style')), false);
  });

  await check('after many re-applications (the page touches its DOM) undo restores the page exactly', async () => {
    const start = await body();
    assert.equal(start, initial, 'the page is as it was at the start');
    await send({
      type: 'applyOps',
      itemId: 'X',
      ops: [
        ...SEATS,
        { op: 'hide', selector: '#note' },
        { op: 'replaceWith', selector: '#deep', html: '<p id="made">x</p>' },
        { op: 'reorder', selector: '#list > li[data-n]', by: 'data-n', dir: 'asc' },
        { op: 'addClass', selector: '#title', className: 'accent' }
      ]
    });
    for (let turn = 0; turn < 6; turn += 1) {
      await frame().locator('#noise').click();
      await settle(60);
    }
    assert.equal(await text(), 'Rebind seats');
    await send({ type: 'clearOps', itemId: 'X' });
    await settle();
    assert.equal(await body(), start);
  });

  await check('the board hears again when the page loses what an item acts on, and when it is back', async () => {
    await send({ type: 'applyOps', itemId: 'G', ops: [{ op: 'hide', selector: '#swapme' }] });
    await settle();
    assert.equal((await lastReply('opsApplied')).matched, 1);
    await frame().evaluate(() => {
      window.__swap = document.getElementById('swapme');
      window.__swap.remove();
    });
    await settle(300);
    assert.deepEqual(await lastReply('opsApplied'), {
      type: 'opsApplied',
      itemId: 'G',
      matched: 0,
      missed: ['#swapme']
    });
    await frame().evaluate(() => document.getElementById('swapzone').prepend(window.__swap));
    await settle(300);
    assert.deepEqual(await lastReply('opsApplied'), { type: 'opsApplied', itemId: 'G', matched: 1, missed: [] });
    await send({ type: 'clearOps', itemId: 'G' });
    await settle();
  });

  await check(
    'a page that rewrites itself every frame is not followed for ever: capped, one warning, then it is left alone',
    async () => {
      await send({ type: 'applyOps', itemId: 'O-6', ops: SEATS });
      await settle();
      await frame().evaluate(() => {
        window.__landed = 0;
        const end = performance.now() + 2500;
        const tick = () => {
          const old = document.getElementById('swapme');
          window.__landed += old.textContent === 'Rebind seats' ? 1 : 0;
          const fresh = document.createElement('span');
          fresh.id = 'swapme';
          fresh.textContent = 'Rebind seat';
          old.replaceWith(fresh);
          if (performance.now() < end) {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      });
      await settle(1400);
      const early = await frame().evaluate(() => window.__landed);
      await settle(1400);
      const late = await frame().evaluate(() => window.__landed);
      // The first frame finds the text the board's own applyOps wrote, so up to 10 re-applications show as 11.
      assert.ok(early > 0 && early <= 11, `at most 10 re-applications in a second (saw ${early})`);
      assert.ok(late <= early, `none after the guard stopped it (${early} then ${late})`);
      const warnings = consoleLines.filter((line) => line.type === 'warning' && /keeps changing/.test(line.text));
      assert.equal(warnings.length, 1, `one console warning (saw ${warnings.length})`);
      await shot('loop-capped', 'rb6');
    }
  );

  await check('a new applyOps arms it again after the guard stopped it', async () => {
    await send({ type: 'applyOps', itemId: 'O-6', ops: SEATS });
    await settle();
    await frame().locator('#swap').click();
    await settle(300);
    assert.equal(await text(), 'Rebind seats');
    await send({ type: 'clearOps', itemId: 'O-6' });
    await settle();
  });

  await check(
    'a closed modal drawer in the page does not stop Show me from drawing; an open one still does',
    async () => {
      const boxes = () => frame().evaluate(() => document.querySelectorAll('[data-review-layer] div').length);
      await send({ type: 'show', target: '#panel', label: 'Closed drawer test', pulse: true });
      await settle(300);
      assert.ok((await boxes()) >= 1, 'the outline is drawn while the drawer is closed');
      await frame().evaluate(() => {
        const drawer = document.getElementById('drawer');
        drawer.style.display = 'block';
        drawer.removeAttribute('aria-hidden');
      });
      await settle(300);
      assert.equal(await boxes(), 0, 'an open modal clears the outline');
      await frame().evaluate(() => {
        const drawer = document.getElementById('drawer');
        drawer.style.display = 'none';
        drawer.setAttribute('aria-hidden', 'true');
      });
      await send({ type: 'clear' });
      await settle();
    }
  );
}

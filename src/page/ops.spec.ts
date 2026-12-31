import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Op } from '../core/round-types';

import { applyOps, clearAllOps, clearOps, reapplyOps } from './ops';

const PAGE = `
<style>.gone { display: none; }</style>
<main id="m" class="page">
  <h1 id="title" class="big">Work</h1>
  <p id="note" hidden>Hidden note</p>
  <p id="css" class="gone">Hidden by the stylesheet</p>
  <button id="b" type="button" data-x="1">Run</button>
  <ul id="list">
    <li id="a" data-n="3">three</li>
    <li id="skip">not ordered</li>
    <li id="b2" data-n="1">one</li>
    <li id="c" data-n="2">two</li>
  </ul>
  <div id="deep" style="color: red">Deep <b>bold</b> text</div>
</main>`;

const html = () => document.body.innerHTML;
const ids = (parent: string) => Array.from(document.querySelectorAll(`#${parent} > *`)).map((el) => el.id);
const $ = (id: string) => document.getElementById(id) as HTMLElement;

beforeEach(() => {
  document.body.innerHTML = PAGE;
});
afterEach(() => {
  clearAllOps(document);
});

describe('each operation', () => {
  it('hide sets display none; undo gives back the exact attribute (none, or the previous style)', () => {
    const before = html();
    const done = applyOps(document, 'i', [
      { op: 'hide', selector: '#title' },
      { op: 'hide', selector: '#deep' }
    ]);
    expect($('title').style.display).toBe('none');
    expect($('deep').style.display).toBe('none');
    expect($('deep').style.color).toBe('red');
    expect(done).toMatchObject({ matched: 2, missed: [] });
    done.undo();
    expect(html()).toBe(before);
    expect($('title').hasAttribute('style')).toBe(false);
  });

  it('show reveals an element hidden by the hidden attribute, by an inline style and by a stylesheet', () => {
    $('title').style.display = 'none';
    const before = html();
    const done = applyOps(document, 'i', [{ op: 'show', selector: '#note, #title, #css' }]);
    expect($('note').hasAttribute('hidden')).toBe(false);
    expect($('title').style.display).not.toBe('none');
    expect(getComputedStyle($('css')).display).not.toBe('none');
    expect(done.matched).toBe(3);
    done.undo();
    expect(html()).toBe(before);
  });

  it('setText replaces the text and undo gives back the very same child nodes', () => {
    const children = Array.from($('deep').childNodes);
    const before = html();
    applyOps(document, 'i', [{ op: 'setText', selector: '#deep', text: '<b>not markup</b>' }]);
    expect($('deep').textContent).toBe('<b>not markup</b>');
    expect($('deep').children).toHaveLength(0);
    clearOps(document, 'i');
    expect(html()).toBe(before);
    expect($('deep').childNodes).toHaveLength(children.length);
    children.forEach((node, at) => expect($('deep').childNodes[at]).toBe(node));
  });

  it('setAttr sets, and undo restores the old value or removes the attribute it created', () => {
    const before = html();
    const done = applyOps(document, 'i', [
      { op: 'setAttr', selector: '#b', name: 'data-x', value: '2' },
      { op: 'setAttr', selector: '#b', name: 'aria-label', value: 'Go' }
    ]);
    expect($('b').getAttribute('data-x')).toBe('2');
    expect($('b').getAttribute('aria-label')).toBe('Go');
    done.undo();
    expect(html()).toBe(before);
    expect($('b').hasAttribute('aria-label')).toBe(false);
  });

  it('setAttr refuses an event attribute and a javascript: address, reports them as missed and changes nothing', () => {
    const before = html();
    const done = applyOps(document, 'i', [
      { op: 'setAttr', selector: '#b', name: 'onclick', value: 'alert(1)' },
      { op: 'setAttr', selector: '#b', name: 'formaction', value: ' JavaScript:alert(1)' }
    ]);
    expect(html()).toBe(before);
    expect(done).toMatchObject({ matched: 0, missed: ['#b'] });
  });

  it('addClass and removeClass change the class list; undo restores the exact class attribute', () => {
    const before = html();
    const done = applyOps(document, 'i', [
      { op: 'addClass', selector: '#title', className: 'accent' },
      { op: 'removeClass', selector: '#title', className: 'big' },
      { op: 'addClass', selector: '#b', className: 'primary' }
    ]);
    expect($('title').className).toBe('accent');
    expect($('b').className).toBe('primary');
    done.undo();
    expect(html()).toBe(before);
    expect($('b').hasAttribute('class')).toBe(false);
  });

  it('reorder asc and desc orders the matched siblings by a numeric attribute and leaves the others where they were', () => {
    const before = html();
    applyOps(document, 'i', [{ op: 'reorder', selector: '#list > li[data-n]', by: 'data-n', dir: 'asc' }]);
    expect(ids('list')).toEqual(['b2', 'skip', 'c', 'a']);
    applyOps(document, 'i', [{ op: 'reorder', selector: '#list > li[data-n]', by: 'data-n', dir: 'desc' }]);
    expect(ids('list')).toEqual(['a', 'skip', 'c', 'b2']);
    clearOps(document, 'i');
    expect(html()).toBe(before);
    expect(ids('list')).toEqual(['a', 'skip', 'b2', 'c']);
  });

  it('reorder compares numbers, not text (10 after 9), and puts a missing or non-numeric value last', () => {
    document.body.innerHTML =
      '<ol id="o"><li id="x" data-n="10"></li><li id="y"></li><li id="z" data-n="9"></li><li id="w" data-n="abc"></li></ol>';
    applyOps(document, 'i', [{ op: 'reorder', selector: '#o > li', by: 'data-n', dir: 'asc' }]);
    expect(ids('o')).toEqual(['z', 'x', 'y', 'w']);
    applyOps(document, 'i', [{ op: 'reorder', selector: '#o > li', by: 'data-n', dir: 'desc' }]);
    expect(ids('o')).toEqual(['x', 'z', 'y', 'w']);
  });

  it('replaceWith inserts the html in place of every match; undo puts back the original node itself', () => {
    const original = $('title');
    const before = html();
    const done = applyOps(document, 'i', [
      { op: 'replaceWith', selector: '#title', html: '<h2 id="new">New <i>title</i></h2>' }
    ]);
    expect(document.getElementById('title')).toBeNull();
    expect($('new').textContent).toBe('New title');
    expect(done.matched).toBe(1);
    done.undo();
    expect(html()).toBe(before);
    expect($('title')).toBe(original);
  });

  it('replaceWith takes plain text, one copy per match', () => {
    const done = applyOps(document, 'i', [{ op: 'replaceWith', selector: '#list > li[data-n]', html: 'x' }]);
    expect(done.matched).toBe(3);
    const copies = Array.from($('list').childNodes).filter((node) => node.nodeType === 3 && node.textContent === 'x');
    expect(copies).toHaveLength(3);
    expect(ids('list')).toEqual(['skip']);
  });
});

describe('replaceWith is inert markup', () => {
  const run = (markup: string) => applyOps(document, 'i', [{ op: 'replaceWith', selector: '#title', html: markup }]);

  it('drops script elements and never runs them', () => {
    const marked = window as unknown as { __ran?: boolean };
    run('<p id="p">ok</p><script>window.__ran = true</script>');
    expect(document.querySelector('script')).toBeNull();
    expect(marked.__ran).toBeUndefined();
    expect($('p').textContent).toBe('ok');
  });

  it('drops inline event attributes and javascript: addresses, keeps harmless attributes', () => {
    run(
      '<a id="l" href="javascript:alert(1)" onclick="alert(1)" title="t">x</a><img id="im" src=x onerror="alert(1)" alt="a"><svg id="s" onload="alert(1)"></svg>'
    );
    expect($('l').hasAttribute('onclick')).toBe(false);
    expect($('l').hasAttribute('href')).toBe(false);
    expect($('l').getAttribute('title')).toBe('t');
    expect($('im').hasAttribute('onerror')).toBe(false);
    expect($('im').getAttribute('alt')).toBe('a');
    expect($('s').hasAttribute('onload')).toBe(false);
  });

  it('drops a script inside a nested element and a frame, whatever the frame carries', () => {
    run('<div><section><script>1</script></section><iframe id="f" srcdoc="<script>1</script>"></iframe></div>');
    expect(document.querySelector('script')).toBeNull();
    expect(document.getElementById('f')).toBeNull();
  });

  it('removes what can load, restyle, redirect or animate an address, and keeps the words and the fields around it', () => {
    run(
      '<form id="fm" action="https://evil.example"><input id="in" name="q"><button id="bt" type="submit">Go</button></form><base href="https://evil.example/"><link rel="stylesheet" href="https://evil.example/x.css"><style>a{background:url(https://evil.example)}</style><meta http-equiv="refresh" content="0;url=https://evil.example">' +
        '<svg id="sv"><a id="sa"><animate attributeName="href" values="javascript:alert(1)"/><text>x</text></a><use href="#x"/><foreignObject><div>y</div></foreignObject></svg>'
    );
    expect(document.documentElement.innerHTML).not.toContain('evil.example');
    for (const tag of ['form', 'base', 'link[rel=stylesheet]', 'meta[http-equiv]', 'animate', 'use']) expect(document.querySelector(tag), tag).toBeNull();
    expect($('in').getAttribute('name')).toBe('q');
    expect($('bt').textContent).toBe('Go');
    expect($('sa').hasAttribute('href')).toBe(false);
    expect($('sv').textContent).toBe('x');
  });

  it('keeps what a mock needs, and drops a style that loads and an address that is not a page', () => {
    run(
      '<div id="mk" class="card" data-n="1" aria-label="Card" style="color:red;padding:4px"><img id="mk-i1" src="data:image/png;base64,AAAA" alt="a"><img id="mk-i2" src="data:image/svg+xml,<svg/>">' +
        '<a id="mk-a1" href="mailto:a@b.c">m</a><a id="mk-a2" href="data:text/html,x">d</a><a id="mk-a3" href="/path?x=1">p</a><span id="mk-s" style="background:url(https://evil.example/x)">s</span>' +
        '<table><tbody><tr><td colspan="2">c</td></tr></tbody></table><button id="mk-b" onclick="x()" type="button">b</button></div>'
    );
    expect(['class', 'data-n', 'aria-label', 'style'].map((name) => $('mk').getAttribute(name))).toEqual(['card', '1', 'Card', 'color:red;padding:4px']);
    expect([$('mk-i1').hasAttribute('src'), $('mk-i2').hasAttribute('src')]).toEqual([true, false]);
    expect([$('mk-a1').hasAttribute('href'), $('mk-a2').hasAttribute('href'), $('mk-a3').hasAttribute('href')]).toEqual([true, false, true]);
    expect($('mk-s').hasAttribute('style')).toBe(false);
    expect(document.querySelector('#mk td')?.getAttribute('colspan')).toBe('2');
    expect([$('mk-b').hasAttribute('onclick'), $('mk-b').getAttribute('type')]).toEqual([false, 'button']);
  });
});

describe('the report', () => {
  it('names a selector that matches nothing in missed, never throws, and still applies the rest', () => {
    const done = applyOps(document, 'i', [
      { op: 'hide', selector: '#nope' },
      { op: 'hide', selector: '#title' }
    ]);
    expect(done).toMatchObject({ matched: 1, missed: ['#nope'] });
    expect($('title').style.display).toBe('none');
  });

  it('treats a selector the browser rejects as matching nothing', () => {
    const bad: Op = { op: 'hide', selector: '<<not a selector' };
    expect(() => applyOps(document, 'i', [bad])).not.toThrow();
    expect(applyOps(document, 'i', [bad])).toMatchObject({ matched: 0, missed: ['<<not a selector'] });
  });

  it('lists a missed selector once, however many operations use it', () => {
    const done = applyOps(document, 'i', [
      { op: 'hide', selector: '#nope' },
      { op: 'addClass', selector: '#nope', className: 'x' }
    ]);
    expect(done.missed).toEqual(['#nope']);
  });

  it('an empty list matches nothing and changes nothing', () => {
    const before = html();
    expect(applyOps(document, 'i', [])).toMatchObject({ matched: 0, missed: [] });
    expect(html()).toBe(before);
  });
});

describe('the same item again, and two items on one node', () => {
  it('applying an item again undoes its previous ops first', () => {
    const before = html();
    applyOps(document, 'i', [{ op: 'hide', selector: '#title' }]);
    applyOps(document, 'i', [{ op: 'addClass', selector: '#b', className: 'primary' }]);
    expect($('title').style.display).toBe('');
    expect($('b').className).toBe('primary');
    clearOps(document, 'i');
    expect(html()).toBe(before);
  });

  it('the undo of an item that was replaced does nothing to the new ops', () => {
    const first = applyOps(document, 'i', [{ op: 'hide', selector: '#title' }]);
    applyOps(document, 'i', [{ op: 'hide', selector: '#b' }]);
    first.undo();
    expect($('b').style.display).toBe('none');
  });

  it('two items on the same node: undoing the first keeps the second, undoing both restores the page', () => {
    const before = html();
    applyOps(document, 'one', [
      { op: 'hide', selector: '#title' },
      { op: 'addClass', selector: '#title', className: 'a' }
    ]);
    applyOps(document, 'two', [
      { op: 'hide', selector: '#title' },
      { op: 'addClass', selector: '#title', className: 'b' }
    ]);
    expect($('title').className).toBe('big a b');
    clearOps(document, 'one');
    expect($('title').style.display).toBe('none');
    expect($('title').className).toBe('big b');
    clearOps(document, 'two');
    expect(html()).toBe(before);
  });

  it('two items on one value: the later one wins, and the earlier one comes back when the later leaves', () => {
    applyOps(document, 'one', [{ op: 'setAttr', selector: '#b', name: 'data-x', value: 'one' }]);
    applyOps(document, 'two', [{ op: 'setAttr', selector: '#b', name: 'data-x', value: 'two' }]);
    expect($('b').getAttribute('data-x')).toBe('two');
    clearOps(document, 'two');
    expect($('b').getAttribute('data-x')).toBe('one');
    clearOps(document, 'one');
    expect($('b').getAttribute('data-x')).toBe('1');
  });

  it('an item that reorders and one that hides: clearing the first leaves the second, then the page is as it was', () => {
    const before = html();
    applyOps(document, 'sort', [{ op: 'reorder', selector: '#list > li[data-n]', by: 'data-n', dir: 'asc' }]);
    applyOps(document, 'hide', [{ op: 'hide', selector: '#a' }]);
    clearOps(document, 'sort');
    expect(ids('list')).toEqual(['a', 'skip', 'b2', 'c']);
    expect($('a').style.display).toBe('none');
    clearOps(document, 'hide');
    expect(html()).toBe(before);
  });

  it('clearOps of an unknown item does nothing, and clearAllOps leaves no leftover', () => {
    const before = html();
    clearOps(document, 'unknown');
    applyOps(document, 'one', [{ op: 'replaceWith', selector: '#title', html: '<h2>x</h2>' }]);
    applyOps(document, 'two', [{ op: 'setText', selector: '#deep', text: 'y' }]);
    clearAllOps(document);
    expect(html()).toBe(before);
  });
});

describe('reapplyOps: the page changed its own DOM', () => {
  it('lays the operations on a node the page replaced, and reports nothing when the result is the same', () => {
    applyOps(document, 'i', [{ op: 'setText', selector: '#b', text: 'Rebind seats' }]);
    const fresh = document.createElement('button');
    fresh.id = 'b';
    fresh.textContent = 'Rebind seat';
    $('b').replaceWith(fresh);
    expect(reapplyOps(document)).toEqual([]);
    expect($('b').textContent).toBe('Rebind seats');
    clearOps(document, 'i');
    expect($('b').textContent).toBe('Rebind seat');
  });

  it('reports an item whose selector the page no longer has, and again when it is back', () => {
    applyOps(document, 'i', [{ op: 'hide', selector: '#b' }]);
    const gone = $('b');
    const place = gone.nextSibling;
    gone.remove();
    expect(reapplyOps(document)).toEqual([{ itemId: 'i', matched: 0, missed: ['#b'] }]);
    $('list').parentElement?.insertBefore(gone, place);
    expect(reapplyOps(document)).toEqual([{ itemId: 'i', matched: 1, missed: [] }]);
    expect($('b').style.display).toBe('none');
  });

  it('is exact after many re-applications: clearing the item gives back the page as it was', () => {
    const before = html();
    applyOps(document, 'i', [
      { op: 'setText', selector: '#title', text: 'Other' },
      { op: 'replaceWith', selector: '#deep', html: '<p id="made">x</p>' },
      { op: 'reorder', selector: '#list > li[data-n]', by: 'data-n', dir: 'asc' },
      { op: 'addClass', selector: '#b', className: 'a b' },
      { op: 'hide', selector: '#note' }
    ]);
    for (let n = 0; n < 5; n += 1) {
      reapplyOps(document);
    }
    clearOps(document, 'i');
    expect(html()).toBe(before);
  });

  it('does not undo what the page wrote since: a class the page set on the node stays when the item leaves', () => {
    applyOps(document, 'i', [{ op: 'addClass', selector: '#title', className: 'accent' }]);
    $('title').className = 'big active';
    reapplyOps(document);
    expect($('title').className).toBe('big active accent');
    clearOps(document, 'i');
    expect($('title').className).toBe('big active');
  });

  it("does not put back an original the page has already dropped (no stale node beside the page's new one)", () => {
    applyOps(document, 'i', [{ op: 'replaceWith', selector: '#deep', html: '<p class="made">x</p>' }]);
    const main = $('m');
    const fresh = document.createElement('div');
    fresh.id = 'deep';
    fresh.textContent = 'New deep';
    main.querySelector('.made')?.replaceWith(fresh);
    reapplyOps(document);
    expect(main.querySelectorAll('#deep')).toHaveLength(0);
    expect(main.querySelectorAll('.made')).toHaveLength(1);
    clearOps(document, 'i');
    expect(main.querySelectorAll('#deep')).toHaveLength(1);
    expect($('deep').textContent).toBe('New deep');
    expect(main.querySelectorAll('.made')).toHaveLength(0);
  });

  it('does not put a child back that the page removed from a list it was sorted in', () => {
    applyOps(document, 'i', [{ op: 'reorder', selector: '#list > li[data-n]', by: 'data-n', dir: 'asc' }]);
    $('a').remove();
    reapplyOps(document);
    clearOps(document, 'i');
    expect(document.getElementById('a')).toBeNull();
    expect(ids('list')).toEqual(['b2', 'skip', 'c']);
  });

  it('with no item applied it does nothing', () => {
    const before = html();
    expect(reapplyOps(document)).toEqual([]);
    expect(html()).toBe(before);
  });
});

describe('insert', () => {
  const promo = '<div class="promo">Free shipping</div>';

  it('I1: puts the new element before, after, first inside or last inside the one it found, and the undo takes it away', () => {
    const original = html();
    for (const where of ['before', 'after', 'prepend', 'append'] as const) {
      const applied = applyOps(document, 'UI-1', [{ op: 'insert', selector: '#list', where, html: promo }]);
      expect(applied.matched).toBe(1);
      const found = document.querySelector('.promo') as HTMLElement;
      expect(found.textContent).toBe('Free shipping');
      const around = {
        before: [found.parentElement?.id, found.nextElementSibling?.id],
        after: [found.parentElement?.id, found.previousElementSibling?.id],
        prepend: [found.parentElement?.id, found.nextElementSibling?.id],
        append: [found.parentElement?.id, found.previousElementSibling?.id]
      }[where];
      // `#list` sits in `#m`; a copy before or after it is a sibling of it, a copy inside it is its first or last child.
      expect(around).toEqual({ before: ['m', 'list'], after: ['m', 'list'], prepend: ['list', 'a'], append: ['list', 'c'] }[where]);
      applied.undo();
      expect(html()).toBe(original);
    }
  });

  it('I2: every match gets its own copy, a selector with no match inserts nothing and is reported, and the html cannot run a script', () => {
    const original = html();
    const applied = applyOps(document, 'UI-1', [
      { op: 'insert', selector: '#list li', where: 'append', html: '<b onclick="alert(1)">x</b><script>alert(2)</script>' },
      { op: 'insert', selector: '#nothing', where: 'after', html: promo }
    ]);
    expect(document.querySelectorAll('#list li > b')).toHaveLength(4);
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('[onclick]')).toBeNull();
    expect(applied.missed).toEqual(['#nothing']);
    applied.undo();
    expect(html()).toBe(original);
  });

  it('I3: after the page rewrites its own markup the new element is laid on again, once', () => {
    applyOps(document, 'UI-1', [{ op: 'insert', selector: '#title', where: 'after', html: promo }]);
    $('m').innerHTML = '<h1 id="title">Work again</h1>';
    expect(document.querySelectorAll('.promo')).toHaveLength(0);
    reapplyOps(document);
    expect(document.querySelectorAll('.promo')).toHaveLength(1);
    expect($('title').nextElementSibling?.className).toBe('promo');
  });
});

describe('selectors mean the elements of the page before anything was inserted', () => {
  const LIST = '<div id="list"><div id="a">A</div><div id="b">B</div></div>';
  const extra = '<div class="extra">New</div>';

  beforeEach(() => {
    document.body.innerHTML = LIST;
  });

  it('D1: a later op of the same item is not shifted by the inserted element', () => {
    applyOps(document, 'one', [
      { op: 'insert', selector: '#a', where: 'before', html: extra },
      { op: 'hide', selector: '#list > div:nth-child(2)' }
    ]);
    expect($('a').style.display).toBe('');
    expect($('b').style.display).toBe('none');
  });

  it("D2: a later item's selector is not shifted onto the html an earlier item inserted", () => {
    applyOps(document, 'one', [{ op: 'insert', selector: '#list', where: 'prepend', html: extra }]);
    applyOps(document, 'two', [{ op: 'hide', selector: '#list > div:first-child' }]);
    expect((document.querySelector('.extra') as HTMLElement).style.display).toBe('');
    expect($('a').style.display).toBe('none');
  });

  it('D3: an op on the inserted html, which the page did not have, applies in the same item and in a later one', () => {
    const applied = applyOps(document, 'one', [
      { op: 'insert', selector: '#a', where: 'before', html: '<div class="extra"><b>x</b></div>' },
      { op: 'addClass', selector: '.extra', className: 'own' }
    ]);
    const later = applyOps(document, 'two', [{ op: 'setText', selector: '#list > .extra:first-child > b', text: 'later' }]);
    expect([...applied.missed, ...later.missed]).toEqual([]);
    expect(document.querySelector('.extra')?.className).toBe('extra own');
    expect(document.querySelector('.extra > b')?.textContent).toBe('later');
  });

  it('D4: an op after replaceWith lands on the replacement, also when it reuses the id of the original', () => {
    const original = $('a');
    const applied = applyOps(document, 'one', [
      { op: 'replaceWith', selector: '#a', html: '<div id="a" class="new">N</div>' },
      { op: 'setText', selector: '#a', text: 'same item' }
    ]);
    const later = applyOps(document, 'two', [{ op: 'addClass', selector: '#list > div:first-child', className: 'later' }]);
    expect([...applied.missed, ...later.missed]).toEqual([]);
    expect($('a')).not.toBe(original);
    expect($('a').textContent).toBe('same item');
    expect($('a').className).toBe('new later');
    expect(original.outerHTML).toBe('<div id="a">A</div>');
  });

  it('D5: a selector that only the shifted position would match is missed, and no element of the page is touched', () => {
    const applied = applyOps(document, 'one', [
      { op: 'insert', selector: '#a', where: 'before', html: extra },
      { op: 'hide', selector: '#list > div:nth-child(3)' }
    ]);
    expect(applied.missed).toEqual(['#list > div:nth-child(3)']);
    expect($('a').hasAttribute('style')).toBe(false);
    expect($('b').hasAttribute('style')).toBe(false);
  });

  it('D6: a selector on a class an earlier op set still works, also after an insert', () => {
    const applied = applyOps(document, 'one', [
      { op: 'insert', selector: '#a', where: 'before', html: extra },
      { op: 'addClass', selector: '#b', className: 'picked' },
      { op: 'hide', selector: '.picked' }
    ]);
    expect(applied.missed).toEqual([]);
    expect($('b').style.display).toBe('none');
  });

  const acrossItems = () => {
    applyOps(document, 'one', [{ op: 'insert', selector: '#list', where: 'prepend', html: extra }]);
    applyOps(document, 'two', [{ op: 'hide', selector: '#list > div:first-child' }]);
  };
  const laid =
    '<div id="list"><div class="extra">New</div><div id="a" style="display: none !important;">A</div><div id="b">B</div></div>';

  it('D7: reapplyOps gives the same page, also after the body is rendered again from the original markup', () => {
    acrossItems();
    expect(html()).toBe(laid);
    reapplyOps(document);
    expect(html()).toBe(laid);
    document.body.innerHTML = LIST;
    reapplyOps(document);
    expect(html()).toBe(laid);
  });

  it('D8: clearing the items in either order gives back the original markup and the same nodes', () => {
    const nodes = [$('list'), $('a'), $('b')];
    for (const order of [
      ['one', 'two'],
      ['two', 'one']
    ]) {
      acrossItems();
      order.forEach((itemId) => clearOps(document, itemId));
      expect(html()).toBe(LIST);
      [$('list'), $('a'), $('b')].forEach((node, at) => expect(node).toBe(nodes[at]));
    }
  });

  it('D9: after replaceWith took one of two, a later op reaches the replacement and the untouched one', () => {
    for (const replacement of ['<div id="a" class="new">N</div>', '<div class="new">N</div>']) {
      const applied = applyOps(document, 'one', [
        { op: 'replaceWith', selector: '#a', html: replacement },
        { op: 'hide', selector: '#a, #b' }
      ]);
      expect(applied.missed).toEqual([]);
      expect((document.querySelector('.new') as HTMLElement).style.display).toBe('none');
      expect($('b').style.display).toBe('none');
      clearOps(document, 'one');
      expect(html()).toBe(LIST);
    }
  });

  it('D10: a later item reaches a replacement of a replacement, but not inserted html that matches too', () => {
    applyOps(document, 'one', [
      { op: 'insert', selector: '#a', where: 'before', html: extra },
      { op: 'replaceWith', selector: '#a', html: '<div class="first">1</div>' }
    ]);
    applyOps(document, 'two', [{ op: 'replaceWith', selector: '#a', html: '<div class="second">2</div>' }]);
    applyOps(document, 'three', [{ op: 'addClass', selector: '#list > div', className: 'seen' }]);
    expect(Array.from(document.querySelectorAll('.seen'), (el) => el.textContent)).toEqual(['2', 'B']);
    reapplyOps(document);
    expect(Array.from(document.querySelectorAll('.seen'), (el) => el.textContent)).toEqual(['2', 'B']);
    ['one', 'two', 'three'].forEach((itemId) => clearOps(document, itemId));
    expect(html()).toBe(LIST);
  });

  it('D11: a selector for descendants also reaches those inside the replacement of an ancestor', () => {
    document.body.innerHTML = '<div id="a"><b>a</b></div><div id="b"><b>b</b></div>';
    applyOps(document, 'one', [{ op: 'replaceWith', selector: '#a', html: '<div id="a"><b>new</b></div>' }]);
    applyOps(document, 'two', [{ op: 'addClass', selector: '#a b, #b b', className: 'seen' }]);
    expect(Array.from(document.querySelectorAll('.seen'), (el) => el.textContent)).toEqual(['new', 'b']);
  });

  it('D12: reorder places the replacement together with the untouched elements, also from another item', () => {
    const list = '<ul id="list"><li id="x" data-n="3">x</li><li id="y" data-n="2">y</li><li id="z" data-n="4">z</li></ul>';
    document.body.innerHTML = list;
    applyOps(document, 'one', [{ op: 'replaceWith', selector: '#x', html: '<li id="new" data-n="1">new</li>' }]);
    applyOps(document, 'two', [{ op: 'reorder', selector: '#list > li', by: 'data-n', dir: 'desc' }]);
    expect(ids('list')).toEqual(['z', 'y', 'new']);
    clearAllOps(document);
    expect(html()).toBe(list);
  });

  it('D13: an element replaced with nothing leaves the others reached, and only them', () => {
    const applied = applyOps(document, 'one', [
      { op: 'insert', selector: '#b', where: 'after', html: extra },
      { op: 'replaceWith', selector: '#a', html: '' },
      { op: 'hide', selector: '#list > div' }
    ]);
    expect(applied.missed).toEqual([]);
    expect($('b').style.display).toBe('none');
    expect(document.querySelector('.extra')?.hasAttribute('style')).toBe(false);
  });
});

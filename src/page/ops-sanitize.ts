/** Attributes whose value is an address: `javascript:` in one of them runs code on a click or a load. */
const ADDRESS = /^(href|src|action|formaction|data|poster|xlink:href|srcset|ping)$/i;
const SCRIPT_ADDRESS = /^(javascript|vbscript|data:text\/html)/i;

/** A value without control characters and spaces, as a browser reads an address (`java\tscript:` runs). */
const compactOf = (value: string): string =>
  Array.from(value)
    .filter((character) => character.charCodeAt(0) > 32)
    .join('');

/** The scheme of an address, lowercase, or `undefined` for a path. */
const schemeOf = (value: string): string | undefined => /^([a-z][a-z0-9+.-]*):/i.exec(compactOf(value))?.[1]?.toLowerCase();

/** An attribute the ops never write: an event handler, `srcdoc`, or an address that runs script. */
export function unsafeAttribute(name: string, value: string): boolean {
  if (/^on/i.test(name) || /^srcdoc$/i.test(name)) {
    return true;
  }
  return ADDRESS.test(name) && SCRIPT_ADDRESS.test(compactOf(value));
}

const table = (names: string): Record<string, true> => Object.fromEntries(names.split(' ').map((name) => [name, true as const]));

/** The elements a mock may contain. Anything else is unwrapped (its children stay) or, for the ones in `DROP`, removed with what is inside. */
const KEEP = table(
  'a abbr address article aside b bdi bdo blockquote br button caption cite code col colgroup data dd del details dfn div dl dt em fieldset figcaption figure footer ' +
    'h1 h2 h3 h4 h5 h6 header hgroup hr i img input ins kbd label legend li main mark menu meter nav ol optgroup option output p picture pre progress q rp rt ruby s samp ' +
    'section select small source span strong sub summary sup table tbody td textarea tfoot th thead time tr u ul var wbr ' +
    'svg g path circle ellipse line polyline polygon rect text tspan defs lineargradient radialgradient stop title desc'
);
/** What can run, load, restyle or redirect: removed with its content. (`form` is not here: it is unwrapped, its fields stay.) */
const DROP = table(
  'script style iframe frame frameset object embed applet base meta link noscript template animate set animatetransform animatemotion foreignobject use image video audio canvas math'
);

const ATTRIBUTES = table(
  'class id title lang dir hidden role tabindex style alt width height colspan rowspan href src name type value placeholder disabled checked selected readonly required ' +
    'for min max step rows cols size span start reversed datetime open target rel label ' +
    'viewbox preserveaspectratio xmlns fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray d points cx cy r rx ry ' +
    'x y x1 y1 x2 y2 dx dy transform opacity offset stop-color stop-opacity gradientunits gradienttransform text-anchor font-size font-weight font-family'
);

/** A style that loads or runs something: a `url(...)`, an `expression(...)`, a `javascript:` address, a binding. */
const ACTIVE_STYLE = /url\s*\(|expression\s*\(|javascript:|behavior\s*:|-moz-binding|@import/i;

/** Whether a mock may carry this attribute: a listed one, `aria-*` or `data-*`; an address only to a web page, a mail or phone link, a path, or (for a picture) a small image. */
function allowedAttribute(tag: string, name: string, value: string): boolean {
  const key = name.toLowerCase();
  if (key.startsWith('on')) return false;
  if (!(Object.hasOwn(ATTRIBUTES, key) || key.startsWith('aria-') || key.startsWith('data-'))) return false;
  if (key === 'style') return !ACTIVE_STYLE.test(value);
  if (key === 'href' || key === 'src') {
    const scheme = schemeOf(value);
    if (scheme === undefined || scheme === 'http' || scheme === 'https') return true;
    if (key === 'href') return scheme === 'mailto' || scheme === 'tel';
    return tag === 'img' && /^data:image\/(png|jpe?g|gif|webp|avif);/i.test(value.trim());
  }
  return true;
}

function clean(parent: ParentNode): void {
  for (const child of Array.from(parent.children)) {
    const tag = child.localName.toLowerCase();
    if (Object.hasOwn(DROP, tag)) {
      child.remove();
      continue;
    }
    clean(child);
    if (!Object.hasOwn(KEEP, tag)) {
      child.replaceWith(...Array.from(child.childNodes));
      continue;
    }
    for (const attribute of Array.from(child.attributes)) {
      if (!allowedAttribute(tag, attribute.name, attribute.value)) child.removeAttribute(attribute.name);
    }
  }
}

/**
 * The html of an `insert` or `replaceWith` as nodes that cannot run, load or send anything: parsed in a template (nothing loads or runs
 * there), then only what a mock needs is kept (see `KEEP`, `ATTRIBUTES`): no script, frame, form, style sheet, link, base, animation or
 * foreign content, no event attribute, no address that is not a page, a mail or phone link, a path or a small picture. Plain text stays text.
 */
export function inertFragment(doc: Document, html: string): DocumentFragment {
  const template = doc.createElement('template');
  template.innerHTML = html;
  clean(template.content);
  return template.content;
}

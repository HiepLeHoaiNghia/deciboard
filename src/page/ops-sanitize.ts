/** Attributes whose value is an address: `javascript:` in one of them runs code on a click or a load. */
const ADDRESS = /^(href|src|action|formaction|data|poster|xlink:href|srcset|ping)$/i;
const SCRIPT_ADDRESS = /^(javascript|vbscript|data:text\/html)/i;

/** An attribute the ops never write: an event handler, `srcdoc`, or an address that runs script. */
export function unsafeAttribute(name: string, value: string): boolean {
  if (/^on/i.test(name) || /^srcdoc$/i.test(name)) {
    return true;
  }
  // Browsers ignore control characters and spaces inside the scheme: `java\tscript:` runs.
  const scheme = Array.from(value)
    .filter((character) => character.charCodeAt(0) > 32)
    .join('');
  return ADDRESS.test(name) && SCRIPT_ADDRESS.test(scheme);
}

/**
 * The html of a `replaceWith` as nodes that cannot run anything: parsed in a template (nothing loads or runs there), then stripped
 * of `script`, `object` and `embed`, of every event attribute, of `srcdoc` and of script addresses. Plain text stays text.
 */
export function inertFragment(doc: Document, html: string): DocumentFragment {
  const template = doc.createElement('template');
  template.innerHTML = html;
  const { content } = template;
  content.querySelectorAll('script, object, embed').forEach((node) => node.remove());
  content.querySelectorAll('*').forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      if (unsafeAttribute(attribute.name, attribute.value)) {
        element.removeAttribute(attribute.name);
      }
    }
  });
  return content;
}

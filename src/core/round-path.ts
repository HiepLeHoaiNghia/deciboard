export type Segment = PropertyKey;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `['items', 3, 'options', 1, 'label']` as `$.items[3].options[1].label`; `$` is the whole round. */
export const pathText = (segments: Segment[]): string =>
  segments.reduce<string>((out, segment) => {
    if (typeof segment === 'number') {
      return `${out}[${segment}]`;
    }
    const key = String(segment);
    return /^[A-Za-z_$][\w$]*$/.test(key) ? `${out}.${key}` : `${out}[${JSON.stringify(key)}]`;
  }, '$');

/** The value of plain JSON at a path; `undefined` when the path leads nowhere. */
export const valueAt = (root: unknown, segments: Segment[]): unknown =>
  segments.reduce<unknown>((value, segment) => {
    if (Array.isArray(value) && typeof segment === 'number') {
      return value[segment];
    }
    return isObject(value) && typeof segment === 'string' ? value[segment] : undefined;
  }, root);

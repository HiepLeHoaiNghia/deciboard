import { roundJsonSchema } from './round-json-schema';
import { isObject, type Segment, valueAt } from './round-path';

type SchemaNode = {
  properties?: Record<string, SchemaNode>;
  items?: SchemaNode;
  oneOf?: SchemaNode[];
  const?: string;
  enum?: unknown[];
};

/** The member of a union (the operations) that the object's `op` names. */
function member(node: SchemaNode | undefined, value: unknown): SchemaNode | undefined {
  if (!node?.oneOf) {
    return node;
  }
  const op = isObject(value) ? value['op'] : undefined;
  return node.oneOf.find((entry) => {
    const named = entry.properties?.['op'];
    return op !== undefined && (named?.const === op || named?.enum?.includes(op));
  });
}

/** The keys the JSON Schema allows at `segments`, or `undefined` when the place is not in it. */
export function allowedKeys(root: unknown, segments: Segment[]): string[] | undefined {
  // The generator returns plain JSON of unknown shape; SchemaNode names the keys read here.
  const tree = roundJsonSchema() as SchemaNode;
  let node: SchemaNode | undefined = tree;
  segments.forEach((segment, at) => {
    node = typeof segment === 'number' ? node?.items : node?.properties?.[String(segment)];
    node = member(node, valueAt(root, segments.slice(0, at + 1)));
  });
  return node?.properties ? Object.keys(node.properties) : undefined;
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length];
}

/** A typo is a key within two edits of an allowed one (or the same word in another case). */
export const closest = (key: string, allowed: string[]): string | undefined =>
  allowed.find((word) => word.toLowerCase() === key.toLowerCase()) ??
  allowed.find((word) => distance(key, word) <= 2 && distance(key, word) < key.length);

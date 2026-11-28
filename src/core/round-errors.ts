import type { z } from 'zod';

import { EXPECTED, HINT, kindOf, LISTS } from './round-hints';
import { allowedKeys, closest } from './round-keys';
import { isObject, pathText, type Segment, valueAt } from './round-path';

/** One mistake in a round: `path` is `$.items[3].options[1].label`; `fix` is one sentence on what to change. */
export type RoundError = { path: string; message: string; fix: string };

/** The object an error is about, in words: `item Q-1, option "short"`. */
function placeOf(root: unknown, container: Segment[]): string {
  const parts: string[] = [];
  for (let at = 0; at < container.length; at += 1) {
    const segment = container[at];
    const next = container[at + 1];
    const here = valueAt(root, container.slice(0, at + 2));
    const field = (key: string): string => (isObject(here) && typeof here[key] === 'string' ? `${here[key]}` : '');
    if (typeof next === 'number' && segment === 'items') {
      parts.push(`item ${field('id') || `#${next + 1}`}`);
      at += 1;
    } else if (typeof next === 'number' && segment === 'options') {
      parts.push(`option ${field('value') ? `"${field('value')}"` : `#${next + 1}`}`);
      at += 1;
    } else if (typeof next === 'number' && segment === 'ops') {
      parts.push(`operation ${next + 1}${field('op') ? ` (${field('op')})` : ''}`);
      at += 1;
    } else if (typeof next === 'number' && (segment === 'groups' || segment === 'conflicts')) {
      parts.push(`${segment === 'groups' ? 'group' : 'conflict'} ${next + 1}`);
      at += 1;
    } else if (typeof segment === 'string') {
      parts.push(`"${segment}"`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'The round';
}

function unknownKeys(issue: z.core.$ZodIssueUnrecognizedKeys, root: unknown): RoundError[] {
  const allowed = allowedKeys(root, issue.path);
  const place = placeOf(root, issue.path);
  return issue.keys.map((key) => {
    const near = allowed && closest(key, allowed);
    const list = allowed
      ? ` The keys allowed here are: ${allowed.join(', ')}.`
      : ' See the JSON Schema for the keys allowed here.';
    return {
      path: pathText([...issue.path, key]),
      message: `${place}: "${key}" is not a key that exists here.`,
      fix: near ? `Rename "${key}" to "${near}".` : `Remove "${key}".${list}`
    };
  });
}

/** What one issue is about: the key it names, how to say it, and the report function that fills in path and place. */
type About = {
  name: string;
  hint: string | undefined;
  key: Segment | undefined;
  actual: unknown;
  report: (message: string, fix: string) => RoundError[];
};

/** Empty text, a list that is too short, a pair that is not a pair. */
function sizeError(
  issue: z.core.$ZodIssueInvalidStringFormat | z.core.$ZodIssueTooSmall | z.core.$ZodIssueTooBig,
  about: About
): RoundError[] {
  const { name, hint, key, actual, report } = about;
  if (issue.code === 'invalid_format' || issue.origin === 'string') {
    return report(`${name} is empty.`, `Write the text for ${name}: ${hint ?? 'one or more words'}.`);
  }
  if (key === 'a' || key === 'b') {
    return report(
      `${name} must be a pair of an item id and an option value.`,
      'Write it as [item id, option value], for example ["Q-1", "yes"].'
    );
  }
  const count = Array.isArray(actual) ? actual.length : 0;
  return report(
    `${name} has ${count} entries, which is not allowed.`,
    LISTS[String(key)] ?? `Give ${name} the number of entries the JSON Schema allows.`
  );
}

/** An error for one zod issue (a few issues, the unknown keys, give several). */
export function errorsOfIssue(issue: z.core.$ZodIssue, root: unknown): RoundError[] {
  if (issue.code === 'unrecognized_keys') {
    return unknownKeys(issue, root);
  }
  const key = issue.path[issue.path.length - 1];
  const name = typeof key === 'number' ? `entry ${key + 1}` : `"${String(key)}"`;
  const place = placeOf(root, issue.path.slice(0, -1));
  const path = pathText(issue.path);
  const actual = valueAt(root, issue.path);
  const hint = typeof key === 'string' ? HINT[key] : undefined;
  const report = (message: string, fix: string): RoundError[] => [{ path, message: `${place}: ${message}`, fix }];
  switch (issue.code) {
    case 'invalid_type': {
      const expected = EXPECTED[issue.expected] ?? issue.expected;
      if (issue.path.length === 0) {
        return [
          {
            path,
            message: `A round must be one JSON object, but this is ${kindOf(actual)}.`,
            fix: 'Write the round as one object with "id", "title", "how", "noPreference", "groups", "items" and, if needed, "conflicts".'
          }
        ];
      }
      return actual === undefined
        ? report(`${name} is missing.`, `Add ${name}: ${hint ?? expected}.`)
        : report(
            `${name} must be ${expected} but is ${kindOf(actual)}.`,
            `Change ${name} to ${expected}${hint ? `: ${hint}` : ''}.`
          );
    }
    case 'invalid_format':
    case 'too_small':
    case 'too_big':
      return sizeError(issue, { name, hint, key, actual, report });
    case 'invalid_value': {
      const allowed = issue.values
        .map((value) => JSON.stringify(value))
        .join(', ')
        .replaceAll('"', '');
      return report(`${name} must be one of ${allowed} but is ${JSON.stringify(actual)}.`, `Use one of: ${allowed}.`);
    }
    case 'invalid_union': {
      const names = 'options' in issue && Array.isArray(issue.options) ? issue.options.join(', ') : '';
      return report(
        actual === undefined
          ? `${name} is missing.`
          : `${name} is ${JSON.stringify(actual)}, and no operation has that name.`,
        names ? `Use one of: ${names}.` : `Change ${name} to a value the JSON Schema allows.`
      );
    }
    case 'custom': {
      const fix = issue.params?.['fix'];
      return [
        { path, message: issue.message, fix: typeof fix === 'string' ? fix : 'Change the value as the message says.' }
      ];
    }
    default:
      return report(issue.message, `Change ${name} so that it holds: ${issue.message}`);
  }
}

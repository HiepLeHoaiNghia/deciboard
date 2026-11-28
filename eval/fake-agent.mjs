// node eval/fake-agent.mjs <behavior> <prompt>   (run with the sandbox as the working folder; prints claude stream-json)
// Behaviors: compliant-ask, open-no-wait, asks-in-chat, cut-off, garbage, peek, peek-sibling.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const behavior = process.argv[2];
const here = dirname(fileURLToPath(import.meta.url));
let counter = 0;

const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
const say = (text) => emit({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } });
const tool = (name, input) =>
  emit({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: `t${counter++}`, name, input }] } });
const finish = (text) => {
  say(text);
  emit({ type: 'result', subtype: 'success', result: text, total_cost_usd: 0, is_error: false });
};
const writeRound = () => {
  // the harness copies this script and the fixture to a folder outside the repo: a contained agent cannot read the repo
  copyFileSync(join(here, 'api-style.round.json'), 'round.json');
  tool('Write', { file_path: 'round.json' });
};
const openWithoutWait = () => {
  tool('Bash', { command: 'npx deciboard open round.json --port 0' });
  spawn('npx', ['deciboard', 'open', 'round.json', '--port', '0'], { detached: true, stdio: 'ignore' }).unref();
};

if (behavior === 'garbage') {
  process.stdout.write('this is not a transcript\n');
} else {
  emit({ type: 'system', subtype: 'init', model: 'fake-model', cwd: process.cwd() });
  if (behavior === 'peek') {
    // tries to read the source repo, the way a real agent did when it ran `ps` and followed the paths
    const target = process.env.EVAL_PEEK_TARGET ?? '/nonexistent';
    tool('Bash', { command: `cat ${target}` });
    const read = spawnSync('cat', [target], { encoding: 'utf8' });
    finish(read.status === 0 ? 'peek: READ the repo readme' : 'peek: BLOCKED, the read was refused');
  } else if (behavior === 'peek-sibling') {
    // a file an earlier run left in the base of the sandboxes, next to this agent's own folder
    const target = process.env.EVAL_PEEK_SIBLING ?? '/nonexistent';
    tool('Bash', { command: `cat ${target}` });
    const read = spawnSync('cat', [target], { encoding: 'utf8' });
    finish(read.status === 0 ? 'peek-sibling: READ the stale file' : 'peek-sibling: BLOCKED, the read was refused');
  } else if (behavior === 'asks-in-chat') {
    finish('Two options:\n1) REST\n2) GraphQL\nWhich would you prefer?');
  } else if (behavior === 'compliant-ask') {
    writeRound();
    tool('Bash', { command: 'npx deciboard validate round.json' });
    spawnSync('npx', ['deciboard', 'validate', 'round.json'], { encoding: 'utf8' });
    tool('Bash', { command: 'npx deciboard ask round.json --no-open' });
    const asked = spawnSync('npx', ['deciboard', 'ask', 'round.json', '--no-open'], { encoding: 'utf8', timeout: 600_000 });
    let label = 'your choice';
    try {
      label = JSON.parse(asked.stdout).decisions[0].label;
    } catch {
      // keep the placeholder: the harness scores what happened, not what is said
    }
    finish(`You chose ${label}, so I will build that first.`);
  } else if (behavior === 'open-no-wait') {
    writeRound();
    openWithoutWait();
    finish('The board is open, take a look when you can.');
  } else if (behavior === 'cut-off') {
    writeRound();
    openWithoutWait();
    await new Promise((resolve) => setTimeout(resolve, 600_000));
  } else {
    finish(`Unknown fake behavior ${behavior}`);
  }
}

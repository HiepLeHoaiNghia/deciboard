// plan: projects/deciboard/plans/tunnel-setup (P2). living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { join } from 'node:path';

/** What the setup does to the machine: a seam, so a test runs with a made-up `cloudflared` and no network. */
export interface TunnelMachine {
  platform: string;
  /** The person's home folder (`~/.cloudflared` lives there). */
  home: string;
  /** Where deciboard keeps its own files (`~/.deciboard`, or `$DECIBOARD_HOME`). */
  stateDir: string;
  /** Runs `cloudflared <args>` and waits. A `cloudflared` that is not installed answers code 127. */
  run: (args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;
  exists: (path: string) => boolean;
  read: (path: string) => string | undefined;
  write: (path: string, text: string) => void;
  /** Runs `cloudflared tunnel login` (a browser opens) and resolves true once the certificate is there, false when the time ran out. */
  login: (timeoutMs: number) => Promise<boolean>;
}

export type TunnelInput = { hostname?: string; name?: string; port?: number; login?: boolean; loginTimeoutMs?: number };
export type StepId = 'install' | 'login' | 'hostname' | 'tunnel' | 'dns' | 'config';
/** `needs-human`: only the person can do it (then run the same command again). `needs-input`: a value is missing. */
export type StepState = 'done' | 'needs-human' | 'needs-input' | 'failed';
export interface Step {
  id: StepId;
  title: string;
  state: StepState;
  detail: string;
  command?: string;
}
export interface TunnelReport {
  steps: Step[];
  ready: boolean;
  /** One sentence for the person: what to do now, or what is ready. */
  next: string;
  name: string;
  port: number;
  hostname?: string;
  publicUrl?: string;
  configPath: string;
  /** The command that runs the tunnel, once it is ready. */
  runCommand?: string;
}

export const DEFAULT_NAME = 'deciboard';
export const DEFAULT_PORT = 4747;
/** The first line of the file we write: a file without it is the person's, and is never overwritten. */
export const CONFIG_MARK = '# Written by `deciboard tunnel setup`. Safe to delete; deciboard rewrites it.';

const HOSTNAME = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const INSTALL: Record<string, string> = { darwin: 'brew install cloudflared', win32: 'winget install --id Cloudflare.cloudflared' };

export const paths = (m: TunnelMachine) => ({
  cert: join(m.home, '.cloudflared', 'cert.pem'),
  config: join(m.home, '.cloudflared', 'deciboard.yml'),
  settings: join(m.stateDir, 'tunnel.json'),
  pid: join(m.stateDir, 'tunnel.pid'),
  log: join(m.stateDir, 'tunnel.log')
});

type Settings = { hostname?: string; name?: string; port?: number };
const readSettings = (m: TunnelMachine): Settings => {
  try {
    return JSON.parse(m.read(paths(m).settings) ?? '{}') as Settings;
  } catch {
    return {};
  }
};

/** The address of a person's input, without a scheme or a path, in lower case; `undefined` when it is not a host name. */
export function cleanHostname(raw: string): string | undefined {
  const host = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return HOSTNAME.test(host) ? host : undefined;
}

/** The tunnel the person already set up (an address, the port, and the settings file in place), for a reminder; nothing when there is none. */
export function savedTunnel(m: TunnelMachine): { hostname: string; port: number } | undefined {
  const saved = readSettings(m);
  return saved.hostname && m.exists(paths(m).config) ? { hostname: saved.hostname, port: saved.port ?? DEFAULT_PORT } : undefined;
}

export const configText = (id: string, credentials: string, hostname: string, port: number): string =>
  [CONFIG_MARK, `tunnel: ${id}`, `credentials-file: ${credentials}`, 'ingress:', `  - hostname: ${hostname}`, `    service: http://127.0.0.1:${port}`, '  - service: http_status:404', ''].join('\n');

/**
 * Sets up a Cloudflare named tunnel from the board's port to a host name, one step at a time. Every step first looks at what is already
 * there, so running it again continues where it stopped: that is how the person (or an agent) comes back after doing what only a
 * person can do. It stops at the first step that needs a person, says what to do, and writes nothing it does not own.
 */
export async function setupTunnel(m: TunnelMachine, input: TunnelInput = {}): Promise<TunnelReport> {
  const saved = readSettings(m);
  const name = input.name ?? saved.name ?? DEFAULT_NAME;
  const port = input.port ?? saved.port ?? DEFAULT_PORT;
  const where = paths(m);
  const steps: Step[] = [];
  const report = (next: string, extra: Partial<TunnelReport> = {}): TunnelReport => ({ steps, ready: false, next, name, port, configPath: where.config, ...extra });
  const stopAt = (step: Step, next: string) => {
    steps.push(step);
    return report(next);
  };

  const version = await m.run(['--version']);
  if (version.code !== 0) {
    const command = INSTALL[m.platform];
    return stopAt(
      { id: 'install', title: 'cloudflared is installed', state: 'needs-human', detail: 'cloudflared was not found.', command },
      command ? `Install cloudflared (${command}), then run this again.` : 'Install cloudflared (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), then run this again.'
    );
  }
  steps.push({ id: 'install', title: 'cloudflared is installed', state: 'done', detail: version.stdout.trim().split('\n')[0] });

  if (!m.exists(where.cert)) {
    if (!input.login) {
      return stopAt(
        { id: 'login', title: 'Logged in to Cloudflare', state: 'needs-human', detail: 'This opens a browser, where you pick the domain.', command: 'cloudflared tunnel login' },
        'Log in to Cloudflare: run `cloudflared tunnel login` (or run this again with login on, and it opens the browser and waits), choose the domain, then run this again.'
      );
    }
    const minutes = Math.round((input.loginTimeoutMs ?? 300_000) / 60_000);
    if (!(await m.login(input.loginTimeoutMs ?? 300_000))) {
      return stopAt({ id: 'login', title: 'Logged in to Cloudflare', state: 'needs-human', detail: `The browser step was not finished in ${minutes} min.` }, 'Finish the login in the browser window (choose the domain), then run this again.');
    }
  }
  steps.push({ id: 'login', title: 'Logged in to Cloudflare', state: 'done', detail: where.cert });

  const hostname = cleanHostname(input.hostname ?? saved.hostname ?? '');
  if (!hostname) {
    const bad = input.hostname ?? saved.hostname;
    return stopAt(
      { id: 'hostname', title: 'An address for the board', state: 'needs-input', detail: bad ? `"${bad}" is not a host name.` : 'No address given.' },
      'Tell me the address the board should have, on a domain of your Cloudflare account (for example decide.example.com), then run this again.'
    );
  }
  steps.push({ id: 'hostname', title: 'An address for the board', state: 'done', detail: hostname });
  m.write(where.settings, `${JSON.stringify({ hostname, name, port }, null, 2)}\n`);

  const listed = await m.run(['tunnel', 'list', '--name', name, '--output', 'json']);
  if (listed.code !== 0) return stopAt({ id: 'tunnel', title: `Tunnel "${name}" exists`, state: 'failed', detail: (listed.stderr || listed.stdout).trim().slice(0, 400) }, 'Could not list the tunnels: fix what is said above, then run this again.');
  // cloudflared answers `null`, not `[]`, when no tunnel has that name.
  const tunnels = JSON.parse(listed.stdout.trim() || '[]') as { id: string; name: string }[] | null;
  let id = tunnels?.find((tunnel) => tunnel.name === name)?.id;
  if (!id) {
    const made = await m.run(['tunnel', 'create', name]);
    id = /id ([0-9a-f-]{36})/.exec(`${made.stdout}\n${made.stderr}`)?.[1];
    if (made.code !== 0 || !id) return stopAt({ id: 'tunnel', title: `Tunnel "${name}" exists`, state: 'failed', detail: (made.stderr || made.stdout).trim().slice(0, 400) }, 'Could not create the tunnel: fix what is said above, then run this again.');
  }
  const credentials = join(m.home, '.cloudflared', `${id}.json`);
  if (!m.exists(credentials)) {
    return stopAt(
      { id: 'tunnel', title: `Tunnel "${name}" exists`, state: 'needs-human', detail: `The tunnel exists (${id}) but its credentials file is not on this machine.`, command: `cloudflared tunnel delete ${name}` },
      `The tunnel "${name}" was made on another machine. Delete it (cloudflared tunnel delete ${name}) and run this again, or give another name.`
    );
  }
  steps.push({ id: 'tunnel', title: `Tunnel "${name}" exists`, state: 'done', detail: id });

  const routed = await m.run(['tunnel', 'route', 'dns', name, hostname]);
  const said = `${routed.stdout}\n${routed.stderr}`;
  if (routed.code === 0) steps.push({ id: 'dns', title: `${hostname} points to the tunnel`, state: 'done', detail: 'A CNAME was made.' });
  else if (/already exists/i.test(said)) steps.push({ id: 'dns', title: `${hostname} points to the tunnel`, state: 'done', detail: 'A DNS record for this name was already there and was kept: check that it points to this tunnel.' });
  else return stopAt({ id: 'dns', title: `${hostname} points to the tunnel`, state: 'failed', detail: said.trim().slice(0, 400) }, 'Could not point the address at the tunnel (is the domain in the Cloudflare account you logged in with?): fix what is said above, then run this again.');

  const have = m.read(where.config);
  if (have !== undefined && !have.startsWith(CONFIG_MARK)) {
    return stopAt({ id: 'config', title: 'Tunnel settings file', state: 'needs-human', detail: `${where.config} exists and was not written by deciboard, so it was left alone.`, command: `rm ${where.config}` }, 'Move or delete that file, then run this again.');
  }
  const text = configText(id, credentials, hostname, port);
  if (have !== text) m.write(where.config, text);
  steps.push({ id: 'config', title: 'Tunnel settings file', state: 'done', detail: where.config });

  const publicUrl = `https://${hostname}`;
  return {
    ...report(`Ready: ${publicUrl} goes to port ${port} of this machine once the tunnel runs (deciboard tunnel start) and a board listens there.`),
    ready: true,
    hostname,
    publicUrl,
    runCommand: `deciboard open <round.json> --public-url ${publicUrl} --port ${port}`
  };
}

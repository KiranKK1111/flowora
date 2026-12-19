import type { BoardElement } from '@/board/types';
import type { HueName } from '@/board/style';
import { sketch, type Sketch } from './sketch';

/**
 * Board templates. Each one is a recipe written with `Sketch`, producing
 * ordinary editable elements. Add a template with `registerTemplate`; the
 * gallery lists whatever is registered.
 */
export interface TemplateDef {
  id: string;
  name: string;
  description: string;
  build: (s: Sketch) => void;
}

const registry = new Map<string, TemplateDef>();

export function registerTemplate(def: TemplateDef): void {
  registry.set(def.id, def);
}

export function allTemplates(): TemplateDef[] {
  return [...registry.values()];
}

export function templateById(id: string): TemplateDef | undefined {
  return registry.get(id);
}

export function buildTemplate(def: TemplateDef): BoardElement[] {
  return sketch(def.build);
}

const MUTED = '#8a93a3';

function title(s: Sketch, x: number, y: number, heading: string, sub?: string): void {
  s.text(x, y, heading, { size: 24, weight: 700 });
  if (sub) s.text(x, y + 38, sub, { size: 14, color: MUTED });
}

/** A database table: a tinted header on top of a list of fields. */
function entity(s: Sketch, x: number, y: number, name: string, fields: string[], hue: HueName): string {
  const head = s.node('rect', x, y, 204, 36, name, { hue, style: { fontWeight: 700, fontSize: 14 } });
  const body = s.node('rect', x, y + 36, 204, fields.length * 22 + 18, fields.join('\n'), {
    style: { textAlign: 'left', fontSize: 13, fontWeight: 450, fill: 'surface', strokeWidth: 1.5 },
  });
  s.group([head, body]);
  return body;
}

const builtin: TemplateDef[] = [
  {
    id: 'flowchart',
    name: 'Basic flowchart',
    description: 'Start, input, a decision with both branches, and an end.',
    build: (s) => {
      const start = s.node('pill', 12, 0, 132, 52, 'Start', { hue: 'mint' });
      const input = s.node('parallelogram', 0, 104, 156, 64, 'Read input', { hue: 'aqua' });
      const check = s.node('diamond', 0, 220, 156, 108, 'Valid?', { hue: 'amber' });
      const work = s.node('rect', 0, 384, 156, 68, 'Process data', { hue: 'blue' });
      const output = s.node('parallelogram', 0, 504, 156, 64, 'Show result', { hue: 'iris' });
      const end = s.node('pill', 12, 620, 132, 52, 'End', { hue: 'rose' });
      const error = s.node('rect', 250, 240, 156, 68, 'Show an error', { hue: 'rose' });
      s.link(start, input);
      s.link(input, check);
      s.link(check, work, { text: 'Yes' });
      s.link(check, error, { text: 'No', sides: ['right', 'left'] });
      s.link(error, input, { sides: ['top', 'right'] });
      s.link(work, output);
      s.link(output, end);
    },
  },
  {
    id: 'architecture',
    name: 'Software architecture',
    description: 'Clients, an API gateway, a backend, data stores and an outside service.',
    build: (s) => {
      title(s, 0, -96, 'System overview', 'How a request travels through the system.');
      const user = s.node('rounded', 0, 130, 120, 92, 'User', { hue: 'lime', icon: 'user' });
      const web = s.node('rounded', 190, 56, 152, 92, 'Web app', { hue: 'aqua', icon: 'browser' });
      const mobile = s.node('rounded', 190, 204, 152, 92, 'Mobile app', { hue: 'aqua', icon: 'mobile' });
      const gateway = s.node('hexagon', 420, 130, 168, 92, 'API gateway', { hue: 'amber', icon: 'gateway' });
      const backend = s.node('rounded', 666, 130, 152, 92, 'Backend service', { hue: 'blue', icon: 'server' });
      const db = s.node('cylinder', 900, 40, 120, 100, 'Database', { hue: 'mint' });
      const cache = s.node('rounded', 894, 196, 132, 92, 'Cache', { hue: 'coral', icon: 'cache' });
      const external = s.node('rounded', 666, 300, 152, 92, 'Email provider', { hue: 'graphite', icon: 'globe', style: { strokeStyle: 'dashed' } });
      s.link(user, web);
      s.link(user, mobile);
      s.link(web, gateway, { text: 'HTTPS' });
      s.link(mobile, gateway);
      s.link(gateway, backend);
      s.link(backend, db, { text: 'SQL' });
      s.link(backend, cache);
      s.link(backend, external, { dashed: true });
    },
  },
  {
    id: 'microservices',
    name: 'Microservices architecture',
    description: 'A gateway in front of four services, each with its own database, joined by an event bus.',
    build: (s) => {
      const client = s.node('rounded', 284, 0, 152, 92, 'Clients', { hue: 'aqua', icon: 'browser' });
      const gateway = s.node('hexagon', 276, 150, 168, 92, 'API gateway', { hue: 'amber', icon: 'gateway' });
      s.link(client, gateway);
      const services: [string, HueName][] = [
        ['Auth', 'iris'],
        ['Orders', 'blue'],
        ['Payments', 'mint'],
        ['Catalog', 'coral'],
      ];
      const bus = s.node('rounded', 150, 640, 420, 72, 'Event bus', { hue: 'orchid', icon: 'queue' });
      services.forEach(([name, hue], i) => {
        const x = i * 190;
        const service = s.node('rounded', x, 310, 140, 92, `${name} service`, { hue, icon: 'service' });
        const db = s.node('cylinder', x + 15, 470, 110, 90, `${name} DB`, { hue, style: { fontSize: 13 } });
        s.link(gateway, service, { sides: ['bottom', 'top'] });
        s.link(service, db);
        if (i > 0) s.link(db, bus, { dashed: true, sides: ['bottom', 'top'], hue: 'orchid' });
      });
    },
  },
  {
    id: 'database',
    name: 'Database relationship diagram',
    description: 'Four tables with keys and one-to-many relationships.',
    build: (s) => {
      const users = entity(s, 0, 0, 'users', ['id  PK', 'name', 'email', 'created_at'], 'blue');
      const orders = entity(s, 320, 0, 'orders', ['id  PK', 'user_id  FK', 'status', 'total'], 'iris');
      const items = entity(s, 320, 240, 'order_items', ['id  PK', 'order_id  FK', 'product_id  FK', 'quantity'], 'amber');
      const products = entity(s, 640, 240, 'products', ['id  PK', 'name', 'price', 'stock'], 'mint');
      s.link(users, orders, { text: '1 : N', endHead: 'dot' });
      s.link(orders, items, { text: '1 : N', endHead: 'dot' });
      s.link(products, items, { text: '1 : N', endHead: 'dot' });
    },
  },
  {
    id: 'api-lifecycle',
    name: 'API request lifecycle',
    description: 'The numbered steps a request takes from the client to the database and back.',
    build: (s) => {
      title(s, 0, -110, 'Life of an API request');
      const client = s.node('rounded', 0, 0, 120, 92, 'Client', { hue: 'lime', icon: 'user' });
      const dns = s.node('rounded', 190, 0, 140, 92, 'DNS + CDN', { hue: 'graphite', icon: 'globe' });
      const lb = s.node('hexagon', 400, 0, 168, 92, 'Load balancer', { hue: 'amber', icon: 'gateway' });
      const api = s.node('rounded', 640, 0, 152, 92, 'API server', { hue: 'blue', icon: 'server' });
      const auth = s.node('rounded', 640, 170, 152, 92, 'Auth check', { hue: 'iris', icon: 'lock' });
      const db = s.node('cylinder', 880, -4, 120, 100, 'Database', { hue: 'mint' });
      const cache = s.node('rounded', 874, 170, 132, 92, 'Cache', { hue: 'coral', icon: 'cache' });
      s.link(client, dns, { text: '1' });
      s.link(dns, lb, { text: '2' });
      s.link(lb, api, { text: '3' });
      s.link(api, auth, { text: '4 Verify' });
      s.link(api, db, { text: '5 Query' });
      s.link(api, cache, { text: '6', sides: ['bottom', 'left'] });
      s.link(api, client, { text: '7 Response', dashed: true, sides: ['top', 'top'], hue: 'mint' });
    },
  },
  {
    id: 'sequence',
    name: 'Sequence diagram',
    description: 'Four participants exchanging messages over time.',
    build: (s) => {
      const names: [string, HueName][] = [
        ['User', 'lime'],
        ['Web app', 'aqua'],
        ['API', 'blue'],
        ['Database', 'mint'],
      ];
      const centre = (i: number) => i * 220 + 70;
      names.forEach(([name, hue], i) => {
        s.node('rounded', i * 220, 0, 140, 48, name, { hue, style: { fontWeight: 650 } });
        s.line(centre(i), 48, centre(i), 440, { dashed: true, hue: 'graphite', width: 1 });
      });
      const messages: [number, number, string, boolean][] = [
        [0, 1, 'Click “Sign in”', false],
        [1, 2, 'POST /login', false],
        [2, 3, 'Find user', false],
        [3, 2, 'User record', true],
        [2, 1, '200 OK + token', true],
        [1, 0, 'Show the dashboard', true],
      ];
      messages.forEach(([from, to, text, reply], i) => {
        const y = 104 + i * 56;
        s.line(centre(from), y, centre(to), y, { text, endHead: reply ? 'arrow' : 'triangle', dashed: reply });
      });
    },
  },
  {
    id: 'decision',
    name: 'Decision-making flow',
    description: 'Frame a problem, weigh the options against criteria, then act or refine.',
    build: (s) => {
      const problem = s.node('rounded', 180, 0, 220, 64, 'Define the problem', { hue: 'blue', style: { fontWeight: 650 } });
      const options = ['Option A', 'Option B', 'Option C'].map((name, i) =>
        s.node('rect', i * 210, 128, 160, 60, name, { hue: 'iris' }),
      );
      const criteria = s.node('diamond', 180, 256, 220, 124, 'Meets the criteria?', { hue: 'amber' });
      const act = s.node('pill', 30, 448, 200, 56, 'Decide and act', { hue: 'mint' });
      const refine = s.node('rect', 350, 446, 200, 60, 'Refine the options', { hue: 'rose' });
      options.forEach((o) => {
        s.link(problem, o, { sides: ['bottom', 'top'] });
        s.link(o, criteria, { sides: ['bottom', 'top'] });
      });
      s.link(criteria, act, { text: 'Yes', sides: ['left', 'top'] });
      s.link(criteria, refine, { text: 'No', sides: ['right', 'top'] });
      s.link(refine, problem, { dashed: true, sides: ['right', 'right'] });
    },
  },
  {
    id: 'mindmap',
    name: 'Mind map',
    description: 'A central topic with six branches and room to grow.',
    build: (s) => {
      const centre = s.node('ellipse', 300, 190, 220, 104, 'Main topic', { hue: 'iris', style: { fontSize: 18, fontWeight: 700 } });
      const branches: [number, number, string, HueName, string[]][] = [
        [0, 30, 'Goals', 'blue', ['Why it matters', 'What success is']],
        [0, 216, 'People', 'mint', ['Who is involved']],
        [0, 402, 'Risks', 'rose', ['What could go wrong']],
        [670, 30, 'Ideas', 'amber', ['Quick wins', 'Big bets']],
        [670, 216, 'Resources', 'aqua', ['Time and budget']],
        [670, 402, 'Next steps', 'coral', ['First action']],
      ];
      for (const [x, y, name, hue, leaves] of branches) {
        const left = x < 300;
        const branch = s.node('pill', x, y, 150, 50, name, { hue, style: { fontWeight: 650 } });
        s.link(centre, branch, { routing: 'curve', endHead: 'none', hue, sides: [left ? 'left' : 'right', left ? 'right' : 'left'] });
        leaves.forEach((leaf, i) => {
          const ly = y - 14 + i * 44 - (leaves.length - 1) * 8;
          const node = s.node('rounded', left ? x - 190 : x + 190, ly, 150, 34, leaf, {
            style: { fontSize: 12.5, stroke: 'none', fill: 'none', textAlign: left ? 'right' : 'left' },
          });
          s.link(branch, node, { routing: 'curve', endHead: 'none', hue, sides: [left ? 'left' : 'right', left ? 'right' : 'left'] });
        });
      }
    },
  },
  {
    id: 'learning',
    name: 'Learning & explanation board',
    description: 'A heading, the idea in steps, a code example, and the things to watch for.',
    build: (s) => {
      title(s, 0, 0, 'How binary search works', 'Find a value in a sorted list by halving the search range each step.');
      const a = s.node('rounded', 0, 110, 160, 64, 'Look at the middle', { hue: 'blue' });
      const b = s.node('diamond', 220, 88, 170, 108, 'Is it the target?', { hue: 'amber' });
      const c = s.node('rounded', 450, 110, 170, 64, 'Drop the wrong half', { hue: 'iris' });
      const done = s.node('pill', 235, 250, 140, 50, 'Found it', { hue: 'mint' });
      s.link(a, b);
      s.link(b, c, { text: 'No' });
      s.link(b, done, { text: 'Yes' });
      s.link(c, a, { dashed: true, sides: ['top', 'top'] });
      s.card(
        'code',
        0,
        340,
        'def binary_search(items, target):\n    low, high = 0, len(items) - 1\n    while low <= high:\n        mid = (low + high) // 2\n        if items[mid] == target:\n            return mid\n        if items[mid] < target:\n            low = mid + 1\n        else:\n            high = mid - 1\n    return -1',
        { language: 'python', title: 'binary_search.py' },
      );
      s.card('info', 400, 340, 'Why it is fast\nEach step halves what is left, so a million items take about 20 steps.', { w: 250 });
      s.card('warning', 400, 450, 'Sorted input only\nOn unsorted data the answer is wrong, not just slow.', { w: 250 });
      s.sticky(690, 96, 'O(log n)\ntime', '#c8efc4', 132);
    },
  },
  {
    id: 'blank',
    name: 'Blank canvas',
    description: 'Start from nothing on a new board.',
    build: () => {},
  },
];

builtin.forEach(registerTemplate);

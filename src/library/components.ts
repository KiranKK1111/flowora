import type { BoardElement } from '@/board/types';
import { STICKY_COLORS } from '@/board/style';
import { sketch, type Sketch } from './sketch';

/**
 * Component library. A component is a named recipe that draws one or more
 * ordinary board elements. Register more with `registerComponent` — the panel,
 * thumbnails and drag-and-drop pick them up automatically.
 */
export type ComponentCategory = 'flowchart' | 'architecture' | 'explain';

export interface ComponentDef {
  id: string;
  name: string;
  category: ComponentCategory;
  keywords?: string;
  build: (s: Sketch) => void;
}

export const CATEGORY_LABELS: Record<ComponentCategory, string> = {
  flowchart: 'Flowchart',
  architecture: 'Architecture',
  explain: 'Explain',
};

const registry = new Map<string, ComponentDef>();

export function registerComponent(def: ComponentDef): void {
  registry.set(def.id, def);
}

export function allComponents(): ComponentDef[] {
  return [...registry.values()];
}

export function componentById(id: string): ComponentDef | undefined {
  return registry.get(id);
}

/** Fresh elements for a component (new ids every call). */
export function buildComponent(def: ComponentDef): BoardElement[] {
  return sketch(def.build);
}

const SAMPLE_CODE = `function greet(name) {
  return \`Hello, \${name}!\`;
}`;

const builtin: ComponentDef[] = [
  /* ── Flowchart ───────────────────────────────────────────────────────── */
  { id: 'flow-start', name: 'Start', category: 'flowchart', keywords: 'begin terminator', build: (s) => s.node('pill', 0, 0, 132, 52, 'Start', { hue: 'mint' }) },
  { id: 'flow-end', name: 'End', category: 'flowchart', keywords: 'stop terminator finish', build: (s) => s.node('pill', 0, 0, 132, 52, 'End', { hue: 'rose' }) },
  { id: 'flow-process', name: 'Process', category: 'flowchart', keywords: 'step action task', build: (s) => s.node('rect', 0, 0, 156, 68, 'Process', { hue: 'blue' }) },
  { id: 'flow-decision', name: 'Decision', category: 'flowchart', keywords: 'if condition branch diamond', build: (s) => s.node('diamond', 0, 0, 156, 108, 'Decision?', { hue: 'amber' }) },
  { id: 'flow-input', name: 'Input', category: 'flowchart', keywords: 'read data parallelogram', build: (s) => s.node('parallelogram', 0, 0, 156, 64, 'Input', { hue: 'aqua' }) },
  { id: 'flow-output', name: 'Output', category: 'flowchart', keywords: 'print write result parallelogram', build: (s) => s.node('parallelogram', 0, 0, 156, 64, 'Output', { hue: 'iris' }) },
  { id: 'flow-database', name: 'Database', category: 'flowchart', keywords: 'storage data cylinder', build: (s) => s.node('cylinder', 0, 0, 116, 96, 'Database', { hue: 'orchid' }) },
  { id: 'flow-document', name: 'Document', category: 'flowchart', keywords: 'file report paper', build: (s) => s.node('document', 0, 0, 144, 84, 'Document', { hue: 'graphite' }) },
  { id: 'flow-connector', name: 'Connector', category: 'flowchart', keywords: 'jump reference circle on-page', build: (s) => s.node('ellipse', 0, 0, 52, 52, 'A', { hue: 'coral', style: { fontWeight: 650 } }) },
  { id: 'flow-subprocess', name: 'Subprocess', category: 'flowchart', keywords: 'predefined routine function', build: (s) => s.node('subprocess', 0, 0, 168, 68, 'Subprocess', { hue: 'blue' }) },

  /* ── Software architecture ───────────────────────────────────────────── */
  { id: 'arch-frontend', name: 'Frontend', category: 'architecture', keywords: 'web app browser ui client spa', build: (s) => s.node('rounded', 0, 0, 152, 92, 'Web app', { hue: 'aqua', icon: 'browser' }) },
  { id: 'arch-backend', name: 'Backend service', category: 'architecture', keywords: 'server api application', build: (s) => s.node('rounded', 0, 0, 152, 92, 'Backend service', { hue: 'blue', icon: 'server' }) },
  { id: 'arch-gateway', name: 'API gateway', category: 'architecture', keywords: 'proxy router ingress load balancer', build: (s) => s.node('hexagon', 0, 0, 168, 92, 'API gateway', { hue: 'amber', icon: 'gateway' }) },
  { id: 'arch-microservice', name: 'Microservice', category: 'architecture', keywords: 'service container pod', build: (s) => s.node('rounded', 0, 0, 140, 92, 'Service', { hue: 'iris', icon: 'service' }) },
  { id: 'arch-database', name: 'Database', category: 'architecture', keywords: 'sql postgres mysql storage', build: (s) => s.node('cylinder', 0, 0, 120, 100, 'Database', { hue: 'mint' }) },
  { id: 'arch-cache', name: 'Cache', category: 'architecture', keywords: 'redis memcached fast', build: (s) => s.node('rounded', 0, 0, 132, 92, 'Cache', { hue: 'coral', icon: 'cache' }) },
  { id: 'arch-broker', name: 'Message broker', category: 'architecture', keywords: 'queue kafka rabbitmq events pubsub', build: (s) => s.node('rounded', 0, 0, 152, 92, 'Message broker', { hue: 'orchid', icon: 'queue' }) },
  { id: 'arch-external', name: 'External service', category: 'architecture', keywords: 'third party api saas integration', build: (s) => s.node('rounded', 0, 0, 152, 92, 'External service', { hue: 'graphite', icon: 'globe', style: { strokeStyle: 'dashed' } }) },
  { id: 'arch-cloud', name: 'Cloud', category: 'architecture', keywords: 'provider aws azure gcp internet network', build: (s) => s.node('cloud', 0, 0, 176, 112, 'Cloud', { hue: 'aqua' }) },
  { id: 'arch-user', name: 'User / client', category: 'architecture', keywords: 'person actor customer', build: (s) => s.node('rounded', 0, 0, 120, 92, 'User', { hue: 'lime', icon: 'user' }) },
  { id: 'arch-mobile', name: 'Mobile app', category: 'architecture', keywords: 'phone ios android client', build: (s) => s.node('rounded', 0, 0, 132, 92, 'Mobile app', { hue: 'aqua', icon: 'mobile' }) },

  /* ── Technical explanation ───────────────────────────────────────────── */
  { id: 'explain-code', name: 'Code snippet', category: 'explain', keywords: 'source example syntax', build: (s) => s.card('code', 0, 0, SAMPLE_CODE, { language: 'javascript', title: 'greet.js' }) },
  { id: 'explain-info', name: 'Information', category: 'explain', keywords: 'card tip fact', build: (s) => s.card('info', 0, 0, 'Good to know\nAdd the detail readers need to follow along.', { w: 268 }) },
  {
    id: 'explain-heading',
    name: 'Heading & description',
    category: 'explain',
    keywords: 'title subtitle section',
    build: (s) => {
      const a = s.text(0, 0, 'Section heading', { size: 26, weight: 700 });
      const b = s.text(0, 42, 'A short description that sets the scene.', { size: 15, color: '#8a93a3' });
      s.group([a, b]);
    },
  },
  { id: 'explain-note', name: 'Note', category: 'explain', keywords: 'card remark aside', build: (s) => s.card('note', 0, 0, 'Note\nSomething worth remembering.', { w: 248 }) },
  { id: 'explain-warning', name: 'Warning', category: 'explain', keywords: 'card caution danger pitfall', build: (s) => s.card('warning', 0, 0, 'Watch out\nA common mistake and how to avoid it.', { w: 268 }) },
  {
    id: 'explain-compare',
    name: 'Comparison',
    category: 'explain',
    keywords: 'versus pros cons side by side table',
    build: (s) => {
      const frame = s.node('rounded', 0, 0, 380, 176, '', { style: { fill: 'surface', stroke: 'ink', strokeWidth: 1 } });
      const left = s.text(20, 16, 'Option A', { size: 15, weight: 700, color: '#3fc39a' });
      const right = s.text(210, 16, 'Option B', { size: 15, weight: 700, color: '#9b7bff' });
      const divider = s.line(190, 16, 190, 160, { hue: 'graphite', width: 1 });
      const rule = s.line(20, 48, 360, 48, { hue: 'graphite', width: 1 });
      const a = s.text(20, 60, '• Simple to set up\n• Fewer moving parts\n• Harder to scale', { size: 13.5, width: 160 });
      const b = s.text(210, 60, '• More flexible\n• Scales further\n• Needs more upkeep', { size: 13.5, width: 160 });
      s.group([frame, left, right, divider, rule, a, b]);
    },
  },
  { id: 'explain-label', name: 'Label', category: 'explain', keywords: 'tag badge chip', build: (s) => s.node('pill', 0, 0, 84, 28, 'Label', { hue: 'iris', style: { fontSize: 12, fontWeight: 650 } }) },
  {
    id: 'explain-annotation',
    name: 'Annotation',
    category: 'explain',
    keywords: 'callout pointer arrow comment',
    build: (s) => {
      const t = s.text(70, 0, 'Explain this part', { size: 14, weight: 550, color: '#f2895c' });
      const arrow = s.line(64, 14, 0, 54, { endHead: 'arrow', hue: 'coral', routing: 'curve' });
      s.group([t, arrow]);
    },
  },
  { id: 'explain-sticky', name: 'Sticky note', category: 'explain', keywords: 'post-it idea memo', build: (s) => s.sticky(0, 0, 'An idea worth keeping', STICKY_COLORS[0], 152) },
];

builtin.forEach(registerComponent);

// Icon — renders lucide icon data as a real <svg> inside React's tree.
//
// The previous build let lucide.createIcons() replace <i data-lucide> placeholders, which
// mutates the DOM behind the renderer's back. Rendering the svg ourselves keeps React in
// control while producing the same markup lucide produced (same size, stroke, colour).
//
// lucide's registry entry is a full svg node: ["svg", rootAttrs, [["path", attrs], ...]].
// Older builds expose a bare child list, so both shapes are accepted.

const ALIASES: Record<string, string> = {
  'alert-triangle': 'triangle-alert',
  'alert-circle': 'circle-alert',
  'alert-octagon': 'octagon-alert',
  'edit': 'square-pen',
  'home': 'house',
  'bar-chart': 'chart-no-axes-column',
};

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

let keyIndex: Record<string, string> | null = null;

function buildIndex(icons: Record<string, any>): Record<string, string> {
  if (keyIndex) return keyIndex;
  const map: Record<string, string> = {};
  Object.keys(icons).forEach((key) => {
    map[normalizeKey(key)] = key;
  });
  keyIndex = map;
  return map;
}

function resolveIcon(name: string): any[] | null {
  const icons = (window.lucide && window.lucide.icons) || {};
  const candidates = [name, ALIASES[name]].filter(Boolean) as string[];
  const index = buildIndex(icons);

  for (const candidate of candidates) {
    const direct = icons[candidate];
    if (Array.isArray(direct)) return direct;
    const key = index[normalizeKey(candidate)];
    if (key && Array.isArray(icons[key])) return icons[key];
  }
  return null;
}

/** Normalise both lucide shapes into a list of child nodes. */
function iconChildren(node: any[]): any[] {
  if (node[0] === 'svg' && Array.isArray(node[2])) return node[2];
  if (Array.isArray(node[0])) return node;
  return [];
}

function renderNode(node: any, key: number | string): any {
  if (!Array.isArray(node)) return null;
  const tag = node[0];
  if (typeof tag !== 'string') return null;
  const attrs = node[1] && typeof node[1] === 'object' ? node[1] : {};
  const children = Array.isArray(node[2]) ? node[2].map((child: any, index: number) => renderNode(child, index)) : undefined;
  return React.createElement(tag, { key, ...attrs }, children);
}

export interface IconProps {
  name: string;
  size?: number;
  style?: React.CSSProperties;
  className?: string;
}

export function Icon({ name, size = 24, style, className }: IconProps) {
  const node = resolveIcon(name);
  if (!node) return null;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={'lucide lucide-' + name + (className ? ' ' + className : '')}
      style={style}
      aria-hidden="true"
    >
      {iconChildren(node).map((child: any, index: number) => renderNode(child, index))}
    </svg>
  );
}

// Ambient declarations for the UMD globals loaded from /__nexrall/cdn/* in index.html.
// esbuild strips types at build time; these exist so the TypeScript language service can
// type-check the React port without npm packages (there is no node_modules in a Worker app).

declare namespace React {
  type CSSProperties = { [key: string]: string | number | undefined };
  type ReactNode = any;
  type ChangeEvent<T = any> = { target: T; currentTarget: T; preventDefault(): void };
  type FormEvent<T = any> = { preventDefault(): void; target: T; currentTarget: T };
  type MouseEvent<T = any> = { target: any; currentTarget: any; preventDefault(): void; stopPropagation(): void };
  type KeyboardEvent<T = any> = { key: string; target: T; preventDefault(): void };
  interface MutableRefObject<T> { current: T }
}

declare const React: {
  createElement: (...args: any[]) => any;
  Fragment: any;
  Component: any;
  useState: <T>(initial: T | (() => T)) => [T, (value: T | ((prev: T) => T)) => void];
  useEffect: (effect: () => void | (() => void), deps?: any[]) => void;
  useMemo: <T>(factory: () => T, deps: any[]) => T;
  useCallback: <T>(fn: T, deps: any[]) => T;
  useRef: <T>(initial: T) => React.MutableRefObject<T>;
  useContext: <T>(context: any) => T;
  createContext: <T>(defaultValue: T) => any;
};

declare const ReactDOM: {
  createRoot: (container: Element) => { render: (node: any) => void };
  createPortal: (children: any, container: Element) => any;
};

declare namespace JSX {
  interface IntrinsicElements {
    [elementName: string]: any;
  }
  type Element = any;
}

declare interface Window {
  lucide?: {
    icons?: Record<string, any>;
    createIcons?: (options?: any) => void;
    createElement?: (iconNode: any) => SVGElement;
  };
}

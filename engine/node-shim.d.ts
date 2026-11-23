/**
 * Minimal types for the few Node APIs that tests and scripts use (design/open-calendar-redesign.md
 * §0: the engine has no dependencies beyond typescript and vitest, so @types/node is not installed).
 * Engine code under src/ never sees these: tsconfig.json includes src only.
 */
declare module 'node:fs' {
  export function readFileSync(path: string | URL, encoding: 'utf-8'): string;
  export function writeFileSync(path: string | URL, data: string, encoding?: 'utf-8'): void;
  export function readdirSync(path: string): string[];
  export function statSync(path: string): { isDirectory(): boolean; mtimeMs: number; size: number };
  export function mkdirSync(path: string | URL, options?: { recursive?: boolean }): void;
  export function existsSync(path: string | URL): boolean;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function relative(from: string, to: string): string;
  export function resolve(...parts: string[]): string;
  export const sep: string;
}
declare module 'node:module' {
  export const builtinModules: string[];
}
declare module 'node:readline' {
  export interface Interface {
    on(event: 'line', listener: (line: string) => void): this;
    close(): void;
  }
  export function createInterface(options: { input: any; terminal?: boolean }): Interface;
}
declare module 'node:child_process' {
  interface Child { stdout: { on(e: 'data', f: (b: { toString(): string }) => void): void }; on(e: 'close', f: (code: number) => void): void }
  export function spawn(cmd: string, args: string[], opts?: { shell?: boolean; cwd?: string }): Child;
}
declare module 'node:os' {
  export function cpus(): unknown[];
}
declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}
interface ImportMeta {
  readonly url: string;
}
declare const process: {
  argv: string[];
  exitCode?: number;
  env: Record<string, string | undefined>;
  exit(code?: number): never;
  memoryUsage(): { heapUsed: number };
  stdout: { write(s: string): boolean };
  stderr?: { write(s: string): boolean };
  stdin?: any;
};

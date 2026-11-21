/**
 * Minimal types for the few Node APIs that tests and scripts use (design/open-calendar-redesign.md
 * §0: the engine has no dependencies beyond typescript and vitest, so @types/node is not installed).
 * Engine code under src/ never sees these: tsconfig.json includes src only.
 */
declare module 'node:fs' {
  export function readFileSync(path: string | URL, encoding: 'utf-8'): string;
  export function writeFileSync(path: string | URL, data: string, encoding?: 'utf-8'): void;
  export function readdirSync(path: string): string[];
  export function statSync(path: string): { isDirectory(): boolean };
  export function mkdirSync(path: string | URL, options?: { recursive?: boolean }): void;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function relative(from: string, to: string): string;
  export const sep: string;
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
declare const process: { argv: string[]; exitCode?: number; memoryUsage(): { heapUsed: number }; stdout: { write(s: string): boolean } };

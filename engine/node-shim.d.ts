/**
 * Minimal types for the few Node APIs that tests and scripts use (design/open-calendar-redesign.md
 * §0: the engine has no dependencies beyond typescript and vitest, so @types/node is not installed).
 * Engine code under src/ never sees these: tsconfig.json includes src only.
 */
declare module 'node:fs' {
  export function readFileSync(path: string | URL, encoding: 'utf-8'): string;
  export function writeFileSync(path: string | URL, data: string, encoding?: 'utf-8'): void;
  export function readdirSync(path: string): string[];
  export function statSync(path: string): { isDirectory(): boolean; isFile(): boolean; mtimeMs: number; size: number };
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function mkdirSync(path: string | URL, options?: { recursive?: boolean }): void;
  export function existsSync(path: string | URL): boolean;
  export function renameSync(from: string, to: string): void;
  export function mkdtempSync(prefix: string): string;
}
declare module 'node:sqlite' {
  type Value = number | string | null;
  export class DatabaseSync {
    constructor(path: string, options?: { readOnly?: boolean });
    exec(sql: string): void;
    prepare(sql: string): {
      run(...params: Value[]): unknown;
      get(...params: Value[]): Record<string, Value> | undefined;
      all(...params: Value[]): Record<string, Value>[];
      all(named: Record<string, Value>): Record<string, Value>[];
    };
    close(): void;
  }
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function relative(from: string, to: string): string;
  export function resolve(...parts: string[]): string;
  export function dirname(path: string): string;
  export function basename(path: string): string;
  export function isAbsolute(path: string): boolean;
  export const posix: { join(...parts: string[]): string; relative(from: string, to: string): string; dirname(path: string): string; normalize(path: string): string };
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
  interface Output { on(e: 'data', f: (b: { toString(): string }) => void): void }
  interface Child { stdin: { write(s: string): boolean; end(): void }; stdout: Output; stderr: Output; kill(): void; on(e: 'close', f: (code: number) => void): void }
  interface Run { encoding?: 'utf-8'; cwd?: string; shell?: boolean; input?: string; timeout?: number; maxBuffer?: number; stdio?: any; env?: Record<string, string | undefined>; windowsHide?: boolean }
  export function execFileSync(cmd: string, args: string[], opts?: Run): string;
  export function spawnSync(cmd: string, args: string[], opts?: Run): { status: number | null; stdout: string; stderr: string; error?: Error };
  export function spawn(cmd: string, args: string[], opts?: { shell?: boolean; cwd?: string; env?: Record<string, string | undefined> }): Child;
}
declare module 'node:os' {
  export function cpus(): unknown[];
  export function tmpdir(): string;
}
declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}
interface ImportMeta {
  readonly url: string;
  readonly dirname: string;
}
declare const process: {
  getBuiltinModule(id: 'node:sqlite'): typeof import('node:sqlite');
  argv: string[];
  exitCode?: number;
  env: Record<string, string | undefined>;
  exit(code?: number): never;
  memoryUsage(): { heapUsed: number };
  cpuUsage(): { user: number; system: number };
  stdout: { write(s: string): boolean };
  stderr?: { write(s: string): boolean };
  stdin?: any;
};

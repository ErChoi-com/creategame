/**
 * The data-oriented store (world-sim-plan §7.2): a table is a set of typed-array columns keyed by
 * row slot, not thousands of objects. Tables are immutable values. A system that changes rows
 * opens a draft; a column is cloned the first time it is written, and seal() returns a new table
 * that shares every column nobody touched. Older tables stay valid, so updates are pure.
 */

export type ColumnKind = 'f32' | 'f64' | 'i32' | 'u8' | 'u16' | 'i16';
type TypedArray = Float32Array | Float64Array | Int32Array | Uint8Array | Uint16Array | Int16Array;

/** A column as readers see it: indexable, not writable. */
export interface ReadColumn {
  readonly [i: number]: number;
  readonly length: number;
}

export type Schema = Readonly<Record<string, ColumnKind>>;

function alloc(kind: ColumnKind, n: number): TypedArray {
  switch (kind) {
    case 'f32': return new Float32Array(n);
    case 'f64': return new Float64Array(n);
    case 'i32': return new Int32Array(n);
    case 'u8': return new Uint8Array(n);
    case 'u16': return new Uint16Array(n);
    case 'i16': return new Int16Array(n);
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 without platform APIs (works the same in every browser and in Node). */
export function toBase64(b: Uint8Array): string {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = ((b[i] as number) << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < b.length ? B64[(n >> 6) & 63]! : '=') + (i + 2 < b.length ? B64[n & 63]! : '=');
  }
  return out;
}

export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i] ?? 'A') << 18) | (B64.indexOf(clean[i + 1] ?? 'A') << 12) | (B64.indexOf(clean[i + 2] ?? 'A') << 6) | B64.indexOf(clean[i + 3] ?? 'A');
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

function grown(col: TypedArray, kind: ColumnKind, capacity: number): TypedArray {
  const next = alloc(kind, capacity);
  next.set(col.subarray(0, Math.min(col.length, capacity)));
  return next;
}

export class Table<S extends Schema> {
  private constructor(
    readonly schema: S,
    readonly count: number,
    readonly capacity: number,
    private readonly cols: Readonly<Record<keyof S, TypedArray>>,
  ) {}

  static empty<S extends Schema>(schema: S, capacity = 64): Table<S> {
    const cols = {} as Record<keyof S, TypedArray>;
    for (const k of Object.keys(schema) as (keyof S)[]) cols[k] = alloc(schema[k] as ColumnKind, capacity);
    return new Table(schema, 0, capacity, cols);
  }

  col(name: keyof S): ReadColumn {
    return this.cols[name];
  }

  read(name: keyof S): ReadColumn {
    return this.cols[name];
  }

  get(name: keyof S, row: number): number {
    return this.cols[name][row] as number;
  }

  draft(): TableDraft<S> {
    return new TableDraft(this.schema, this.count, this.capacity, this.cols);
  }

  /** A JSON-safe copy: each column's used rows as base64 bytes (open-calendar §12.2: a save). */
  snapshot(): { count: number; cols: Record<string, string> } {
    const cols: Record<string, string> = {};
    for (const k of Object.keys(this.schema) as (keyof S & string)[]) {
      const c = this.cols[k];
      cols[k] = toBase64(new Uint8Array(c.buffer, c.byteOffset, this.count * c.BYTES_PER_ELEMENT));
    }
    return { count: this.count, cols };
  }

  static restore<S extends Schema>(schema: S, snap: { count: number; cols: Record<string, string> }): Table<S> {
    const capacity = Math.max(64, snap.count * 2);
    const cols = {} as Record<keyof S, TypedArray>;
    for (const k of Object.keys(schema) as (keyof S & string)[]) {
      const col = alloc(schema[k] as ColumnKind, capacity);
      const bytes = fromBase64(snap.cols[k] ?? '');
      new Uint8Array(col.buffer).set(bytes.subarray(0, Math.min(bytes.length, col.byteLength)));
      cols[k] = col;
    }
    return new Table(schema, snap.count, capacity, cols);
  }

  /** Internal: used by TableDraft.seal(). */
  static sealed<S extends Schema>(schema: S, count: number, capacity: number, cols: Record<keyof S, TypedArray>): Table<S> {
    return new Table(schema, count, capacity, cols);
  }
}

export class TableDraft<S extends Schema> {
  private readonly cols: Record<keyof S, TypedArray>;
  private readonly owned = new Set<keyof S>();
  private sealedOnce = false;
  /**
   * Whether this table has a `closed` column: only STUDIOS does (world.ts). A closed
   * company's row is frozen (design/companies-plan.md §4.5, iteration-log 2026-12-10):
   * it makes, buys, bids, borrows and pays nothing, so no write lands on it once its
   * `closed` year is stamped. Reads are unaffected — pricing at a collapse still reads
   * the row. closeStudio / closeSubsidiary do their own zeroing before stamping `closed`,
   * so their writes still land; the stamp itself is always allowed.
   */
  private readonly hasClosed: boolean;

  constructor(
    private readonly schema: S,
    private _count: number,
    private capacity: number,
    base: Readonly<Record<keyof S, TypedArray>>,
  ) {
    this.cols = { ...base };
    this.hasClosed = 'closed' in schema;
  }

  get size(): number {
    return this._count;
  }

  get count(): number {
    return this._count;
  }

  read(name: keyof S): ReadColumn {
    return this.cols[name];
  }

  get(name: keyof S, row: number): number {
    return this.cols[name][row] as number;
  }

  bump(name: keyof S, row: number, delta: number): void {
    const c = this.write(name);
    c[row] = (c[row] as number) + delta;
  }

  /** A writable column. Cloned from the base on first write, so the base table never changes.
   * Raw column access: it does NOT apply the freeze in set() — only use it for tables with no
   * `closed` column (today: people-table bulk writes in calendar.ts / yearly.ts). */
  write(name: keyof S): TypedArray {
    if (this.sealedOnce) throw new Error('draft already sealed');
    if (!this.owned.has(name)) {
      this.cols[name] = this.cols[name].slice() as TypedArray;
      this.owned.add(name);
    }
    return this.cols[name];
  }

  set(name: keyof S, row: number, value: number): void {
    // The freeze (see hasClosed above): a write to a closed company's row is dropped
    // silently — the money a dead studio's in-flight film earns, for instance, goes to
    // the lenders offstage by never landing on the row. No event records the diversion.
    if (this.hasClosed && name !== 'closed') {
      const closed = (this.cols as unknown as Record<string, TypedArray>)['closed'];
      if (closed && closed[row] !== 0) return;
    }
    this.write(name)[row] = value;
  }

  /** Append a zeroed row and return its slot. Grows every column when full. */
  add(): number {
    if (this._count === this.capacity) {
      this.capacity = Math.max(64, this.capacity * 2);
      for (const k of Object.keys(this.schema) as (keyof S)[]) {
        this.cols[k] = grown(this.cols[k], this.schema[k] as ColumnKind, this.capacity);
        this.owned.add(k);
      }
    }
    return this._count++;
  }

  seal(): Table<S> {
    this.sealedOnce = true;
    return Table.sealed(this.schema, this._count, this.capacity, this.cols);
  }
}

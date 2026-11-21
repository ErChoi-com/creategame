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

  /** Internal: used by TableDraft.seal(). */
  static sealed<S extends Schema>(schema: S, count: number, capacity: number, cols: Record<keyof S, TypedArray>): Table<S> {
    return new Table(schema, count, capacity, cols);
  }
}

export class TableDraft<S extends Schema> {
  private readonly cols: Record<keyof S, TypedArray>;
  private readonly owned = new Set<keyof S>();
  private sealedOnce = false;

  constructor(
    private readonly schema: S,
    private count: number,
    private capacity: number,
    base: Readonly<Record<keyof S, TypedArray>>,
  ) {
    this.cols = { ...base };
  }

  get size(): number {
    return this.count;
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

  /** A writable column. Cloned from the base on first write, so the base table never changes. */
  write(name: keyof S): TypedArray {
    if (this.sealedOnce) throw new Error('draft already sealed');
    if (!this.owned.has(name)) {
      this.cols[name] = this.cols[name].slice() as TypedArray;
      this.owned.add(name);
    }
    return this.cols[name];
  }

  set(name: keyof S, row: number, value: number): void {
    this.write(name)[row] = value;
  }

  /** Append a zeroed row and return its slot. Grows every column when full. */
  add(): number {
    if (this.count === this.capacity) {
      this.capacity = Math.max(64, this.capacity * 2);
      for (const k of Object.keys(this.schema) as (keyof S)[]) {
        this.cols[k] = grown(this.cols[k], this.schema[k] as ColumnKind, this.capacity);
        this.owned.add(k);
      }
    }
    return this.count++;
  }

  seal(): Table<S> {
    this.sealedOnce = true;
    return Table.sealed(this.schema, this.count, this.capacity, this.cols);
  }
}

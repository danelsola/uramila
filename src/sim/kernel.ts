/**
 * Núcleo del motor en WebAssembly SIMD: calcula cuatro celdas a la vez. El módulo se genera aquí
 * mismo, sin compilador ni archivos binarios, con las posiciones de los campos ya resueltas.
 * Hace las mismas cuentas que la versión en JavaScript de `engine.ts`, que queda como reserva.
 */

/** Campos en el orden en que están en memoria. */
export const FIELDS = [
  'h', 'hPeak', 'z', 'surface', 'fL', 'fR', 'fT', 'fB', 'keep', 'infilStep', 'infilLeft', 'rainMask',
] as const;
export type Field = (typeof FIELDS)[number];

export interface KernelSettings {
  /** Ancho de una fila con márgenes, en celdas. */
  w: number;
  /** Celdas por campo. */
  size: number;
  pipe: number;
  /** Área de celda entre paso de tiempo. */
  volume: number;
  /** Paso de tiempo entre área de celda. */
  perCell: number;
  dry: number;
}

export interface Kernel {
  /** z + h en un tramo, de la celda `from` a la `to`. */
  surface: (from: number, to: number) => void;
  /** Flujos de salida de un tramo de fila. */
  flow: (from: number, to: number) => void;
  /** Balance de agua de un tramo de fila. */
  depth: (from: number, to: number, rain: number) => void;
}

type Code = number[];

function unsigned(value: number): Code {
  const out: Code = [];
  do {
    const low = value & 0x7f;
    value >>>= 7;
    out.push(value ? low | 0x80 : low);
  } while (value);
  return out;
}
const float = (value: number): Code => [...new Uint8Array(new Float32Array([value]).buffer)];
const section = (id: number, body: Code): Code => [id, ...unsigned(body.length), ...body];
const list = (items: Code[]): Code => [...unsigned(items.length), ...items.flat()];
const text = (value: string): Code => list([...value].map((c) => [c.charCodeAt(0)]));
const simd = (opcode: number): Code => [0xfd, ...unsigned(opcode)];

const I32 = 0x7f;
const F32 = 0x7d;
const V128 = 0x7b;
const get = (local: number): Code => [0x20, ...unsigned(local)];
const set = (local: number): Code => [0x21, ...unsigned(local)];
const splat = (value: number): Code => [0x43, ...float(value), ...simd(0x13)];
const op = (opcode: number) => (a: Code, b: Code): Code => [...a, ...b, ...simd(opcode)];
const add = op(0xe4);
const sub = op(0xe5);
const mul = op(0xe6);
const div = op(0xe7);
const min = op(0xe8);
const max = op(0xe9);
const sum = (first: Code, ...rest: Code[]): Code => rest.reduce(add, first);

/** Bytes libres al principio, para que ningún desplazamiento salga negativo. */
const HEAD = 4096;
export const fieldOffset = (field: Field, size: number): number =>
  HEAD + FIELDS.indexOf(field) * Math.ceil(size / 4) * 16;
export const memoryPages = (size: number): number =>
  Math.ceil((HEAD + FIELDS.length * Math.ceil(size / 4) * 16) / 65536);

/** Devuelve null si el navegador no admite SIMD. */
export function createKernel(memory: WebAssembly.Memory, settings: KernelSettings): Kernel | null {
  const { w, size, pipe, volume, perCell, dry } = settings;
  const at = (field: Field, shift: number): Code => [2, ...unsigned(fieldOffset(field, size) + shift * 4)];
  const load = (field: Field, shift = 0): Code => [...get(0), ...simd(0x00), ...at(field, shift)];
  const store = (field: Field, value: Code): Code => [...get(0), ...value, ...simd(0x0b), ...at(field, 0)];

  /** Función con un bucle de cuatro en cuatro celdas; los parámetros 0 y 1 son bytes. */
  const loop = (vectors: number, body: Code): Code => {
    const code = [
      ...list(vectors ? [[...unsigned(vectors), V128]] : []),
      ...[0x03, 0x40],
      ...body,
      ...[...get(0), 0x41, 16, 0x6a, 0x22, 0],
      ...[...get(1), 0x49, 0x0d, 0],
      ...[0x0b, 0x0b],
    ];
    return [...unsigned(code.length), ...code];
  };

  const surface = loop(0, store('surface', add(load('z'), load('h'))));

  // Vectores locales: 2 rozamiento, 3 nivel, 4-7 flujos, 8 límite.
  const out = (flow: Field, shift: number): Code =>
    max(
      splat(0),
      add(mul(get(2), load(flow)), mul(splat(pipe), sub(get(3), load('surface', shift)))),
    );
  const flow = loop(7, [
    ...load('keep'), ...set(2),
    ...load('surface'), ...set(3),
    ...out('fL', -1), ...set(4),
    ...out('fR', 1), ...set(5),
    ...out('fT', -w), ...set(6),
    ...out('fB', w), ...set(7),
    ...min(splat(1), div(mul(load('h'), splat(volume)), sum(get(4), get(5), get(6), get(7), splat(1e-6)))),
    ...set(8),
    ...store('fL', mul(get(4), get(8))),
    ...store('fR', mul(get(5), get(8))),
    ...store('fT', mul(get(6), get(8))),
    ...store('fB', mul(get(7), get(8))),
  ]);

  // Parámetro 2: lluvia. Vectores locales: 3 calado, 4 infiltración.
  const inward = sum(load('fR', -1), load('fL', 1), load('fB', -w), load('fT', w));
  const outward = sum(load('fL'), load('fR'), load('fT'), load('fB'));
  const depth = loop(2, [
    ...sum(
      load('h'),
      mul(splat(perCell), sub(inward, outward)),
      mul([...get(2), ...simd(0x13)], load('rainMask')),
    ),
    ...set(3),
    ...max(splat(0), min(min(load('infilStep'), load('infilLeft')), get(3))),
    ...set(4),
    ...store('infilLeft', sub(load('infilLeft'), get(4))),
    ...max(splat(0), sub(sub(get(3), get(4)), splat(dry))),
    ...set(3),
    ...store('h', get(3)),
    ...store('hPeak', max(load('hPeak'), get(3))),
  ]);

  const bytes = new Uint8Array([
    ...[0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0],
    ...section(1, list([[0x60, 2, I32, I32, 0], [0x60, 3, I32, I32, F32, 0]])),
    ...section(2, list([[...text('e'), ...text('m'), 2, 0, ...unsigned(memoryPages(size))]])),
    ...section(3, list([[0], [0], [1]])),
    ...section(7, list([[...text('s'), 0, 0], [...text('f'), 0, 1], [...text('d'), 0, 2]])),
    ...section(10, list([surface, flow, depth])),
  ]);
  if (!WebAssembly.validate(bytes)) return null;
  const { exports } = new WebAssembly.Instance(new WebAssembly.Module(bytes), { e: { m: memory } });
  const s = exports.s as (from: number, to: number) => void;
  const f = exports.f as (from: number, to: number) => void;
  const d = exports.d as (from: number, to: number, rain: number) => void;
  return {
    surface: (from, to) => s(from * 4, to * 4),
    flow: (from, to) => f(from * 4, to * 4),
    depth: (from, to, rain) => d(from * 4, to * 4, rain),
  };
}

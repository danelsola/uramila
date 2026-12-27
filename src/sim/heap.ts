/** Montículo binario de pares [prioridad, celda]. */
export type Heap = [number, number][];

export function push(heap: Heap, item: [number, number]): void {
  let i = heap.push(item) - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent][0] <= heap[i][0]) break;
    [heap[parent], heap[i]] = [heap[i], heap[parent]];
    i = parent;
  }
}

export function pop(heap: Heap): [number, number] {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length === 0) return top;
  heap[0] = last;
  for (let i = 0; ; ) {
    let small = i;
    for (const child of [2 * i + 1, 2 * i + 2]) {
      if (child < heap.length && heap[child][0] < heap[small][0]) small = child;
    }
    if (small === i) return top;
    [heap[small], heap[i]] = [heap[i], heap[small]];
    i = small;
  }
}

// Böngésző-globálisok Node-hoz (csak a szimulációhoz).
const g = globalThis as any;
const store = new Map<string, string>();
g.localStorage ??= { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
g.addEventListener ??= () => {};
g.window ??= g;
g.document ??= { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {} };

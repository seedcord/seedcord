import type { InspectOptions, inspect as nodeInspect } from 'node:util';

const INSPECT = Symbol.for('nodejs.util.inspect.custom');

const prepared = new WeakSet<object>();

// Vitest only compares and prints an object's own properties. a getter on its class isn't one
export function ownGetters<View extends object>(view: View, ...names: readonly (keyof View)[]): void {
    if (!prepared.has(view)) prepare(view);
    // justified: every instance of a class has a prototype
    const prototype = Reflect.getPrototypeOf(view) as object;
    for (const name of names) {
        Object.defineProperty(view, name, {
            enumerable: true,
            configurable: true,
            get: () => Reflect.get(prototype, name) as unknown
        });
    }
}

function prepare(view: object): void {
    prepared.add(view);
    Object.setPrototypeOf(view, readableByCopies(view));
    // console.log prints [Getter] without this
    Object.defineProperty(view, INSPECT, {
        configurable: true,
        value: (_depth: number, options: InspectOptions, inspect: typeof nodeInspect) =>
            `${view.constructor.name} ${inspect({ ...view }, options)}`
    });
}

// these getters read the view's private fields even on a copy. Vitest makes a copy with the same prototype to show a
// failed toMatchObject()
function readableByCopies(view: object): object {
    // justified: every instance of a class has a prototype
    const own = Reflect.getPrototypeOf(view) as object;
    const bound = Object.create(own) as object; // justified: Object.create() returns any
    for (let from: object | null = own; from && from !== Object.prototype; from = Reflect.getPrototypeOf(from)) {
        for (const [name, property] of Object.entries(Object.getOwnPropertyDescriptors(from))) {
            if (!property.get) continue;
            const get = (): unknown => Reflect.get(own, name, view);
            Object.defineProperty(bound, name, { configurable: true, get });
        }
    }
    return bound;
}

import { Envapter, merge, PortableSource } from 'envapt';

// binds a source because envapt reads a snapshot of process.env. a later write to process.env doesn't reach it
export function withEnv(vars: Readonly<Record<string, string>>): Disposable {
    const previous = Envapter.source;
    Envapter.useSource(merge(previous, new PortableSource(vars)));
    return { [Symbol.dispose]: () => Envapter.useSource(previous) };
}

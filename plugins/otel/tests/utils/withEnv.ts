import { Envapter, merge, PortableSource } from 'envapt';

// binds a source because envapt reads a snapshot of process.env. writing to process.env afterwards doesn't change it
export function withEnv(vars: Readonly<Record<string, string>>): Disposable {
    const previous = Envapter.source;
    Envapter.useSource(merge(previous, new PortableSource(vars)));
    return { [Symbol.dispose]: () => Envapter.useSource(previous) };
}

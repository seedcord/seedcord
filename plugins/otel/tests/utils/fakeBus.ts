import { EventEmitter } from 'node:events';

/** Stands in for core's Bus, letting a test publish the framework's own keys. */
export class FakeBus extends EventEmitter {
    public fire(key: string, data?: unknown): void {
        this.emit(key, data);
    }
}

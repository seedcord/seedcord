import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';

export class EdgeContextManager extends AsyncLocalStorageContextManager {
    // workerd doesn't have AsyncLocalStorage.disable()
    public override disable(): this {
        return this;
    }
}

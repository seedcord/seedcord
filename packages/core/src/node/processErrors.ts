import { reportUnknownFault } from '#src/notices/reportUnknownFault';

import type { CoreBase } from '#interfaces/CoreBase';
import type { CoordinatedShutdown } from '#node/Lifecycle/CoordinatedShutdown';

/** @internal */
export function registerProcessErrors(core: CoreBase, shutdown: CoordinatedShutdown): () => void {
    const onRejection = (reason: unknown): void => {
        reportUnknownFault(core, reason, 'process:unhandledRejection');
    };

    const onException = (caught: unknown): void => {
        reportUnknownFault(core, caught, 'process:uncaughtException');
        // node does not exit on its own once a listener is registered
        void shutdown.run(1);
    };

    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);

    return () => {
        process.off('unhandledRejection', onRejection);
        process.off('uncaughtException', onException);
    };
}

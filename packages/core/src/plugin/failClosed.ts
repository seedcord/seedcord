import { reportUnknownFault } from '#src/notices/reportUnknownFault';

import type { CoreBase } from '#interfaces/CoreBase';
import type { BrokenHook } from './runAround';

// a broken hook stops the call so the bug shows up on the first call in dev. aroundDispatch does the same
export function failClosed(core: CoreBase): BrokenHook<never> {
    return {
        fail: (caught) => {
            throw caught;
        },
        report: (caught, hook) => reportUnknownFault(core, caught, hook)
    };
}

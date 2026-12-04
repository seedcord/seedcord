import { Logger } from '@seedcord/logger';

import { InFlight } from '#src/lifecycle/InFlight';

export function admitted(): InFlight {
    const inFlight = new InFlight(new Logger('Test'), 'Test');
    inFlight.open();
    return inFlight;
}

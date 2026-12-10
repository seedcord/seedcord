import { Kv } from '#src/kv/Kv';

import type { Config } from '@seedcord/types';
import type { ArraySlice } from 'type-fest';

type Owner = ArraySlice<ConstructorParameters<typeof Kv>, 2>;

// kv tests need many drivers, but a test host takes only one driver
export function kvOf(driver: NonNullable<Config['kv']>, owner: Owner = ['app']): Kv {
    return new Kv(driver, (_event, work) => work(), ...owner);
}

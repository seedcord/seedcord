import { Kv } from '#src/kv/Kv';

import type { Config } from '@seedcord/types';
import type { ArraySlice } from 'type-fest';

type Owner = ArraySlice<ConstructorParameters<typeof Kv>, 2>;

// kv tests build many Kvs over different drivers. The test host holds only one
export function kvOf(driver: NonNullable<Config['kv']>, owner: Owner = ['app']): Kv {
    return new Kv(driver, (_event, work) => work(), ...owner);
}

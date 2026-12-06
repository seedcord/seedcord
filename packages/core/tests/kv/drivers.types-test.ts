import Keyv from 'keyv';
import { createStorage } from 'unstorage';
import { expectTypeOf } from 'vite-plus/test';

import { D1Driver } from '#src/kv/D1Driver';
import { KeyvDriver } from '#src/kv/KeyvDriver';
import { UnstorageDriver } from '#src/kv/UnstorageDriver';

import type { D1Database } from '@cloudflare/workers-types';
import type { Storage } from 'unstorage';

declare const d1: D1Database;

expectTypeOf(new KeyvDriver(new Keyv<string>()).keyv).toEqualTypeOf<Keyv<string>>();
expectTypeOf(new UnstorageDriver(createStorage()).storage).toEqualTypeOf<Storage>();
expectTypeOf(new D1Driver(d1).database).toEqualTypeOf<D1Database>();

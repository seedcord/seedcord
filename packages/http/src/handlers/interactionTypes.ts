import type { Payloads } from './interaction/Payloads';
import type { MiddlewareKind } from '@seedcord/core';
import type { ValueOf } from 'type-fest';

export type ValidInteractionTypes = ValueOf<Payloads>;

export type Repliables = Payloads[MiddlewareKind];

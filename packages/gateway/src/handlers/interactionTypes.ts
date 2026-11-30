import type { Payloads } from './interaction/Payloads';
import type { MiddlewareKind } from '@seedcord/core';
import type { ClientEvents, Events, ModalSubmitInteraction } from 'discord.js';
import type { ExcludeStrict, ValueOf } from 'type-fest';

export type ValidInteractionTypes = ValueOf<Payloads>;

export type ValidNonInteractionKeys = ExcludeStrict<keyof ClientEvents, `${Events.InteractionCreate}`>;

export type ValidEventTypes = ValidInteractionTypes | ClientEvents[ValidNonInteractionKeys];

export type Repliables = Payloads[MiddlewareKind];

export type NonModalInteraction = ExcludeStrict<Repliables, ModalSubmitInteraction>;

import { Notice, CustomId, ButtonRoute, ModalRoute, UserMenuRoute } from '@seedcord/core';
import { DispatchContext } from '@seedcord/core/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { HostReader } from '@seedcord/types/internal';
import { describe, expect, it } from 'vite-plus/test';

import { gatewayReader } from '#handlers/gatewayReader';
import { ButtonHandler, ModalHandler, UserMenuHandler } from '#handlers/interaction/components';
import { built } from '#tests/utils/built';

import type { Core } from '#interfaces/Core';
import type { MatchCases } from '@seedcord/core/internal';
import type { ButtonInteraction, ModalSubmitInteraction, UserSelectMenuInteraction } from 'discord.js';

const dispatch = new DispatchContext('slash', 'probe');

const USER = '853472916483920128';
const GUILD = '697894561234567890';
const ROLE = '912345678901234567';
const MSG = '1284567890123456789';

const core = { [HostReader]: gatewayReader } as unknown as Core;

// runs fn, asserts it threw a Notice, and returns the concrete denial's stamped name
function denialNameFrom(fn: () => unknown): string {
    try {
        fn();
    } catch (e) {
        expect(e).toBeInstanceOf(Notice);
        return (e as Notice).name;
    }
    throw new Error('expected a Notice to be thrown');
}

// a minimal fake per kind is enough because the bases read only a couple fields off the event.
function button(customId: string): ButtonInteraction<'cached'> {
    return { customId } as unknown as ButtonInteraction<'cached'>;
}
function modal(customId: string, inputs: Record<string, string>): ModalSubmitInteraction<'cached'> {
    return {
        customId,
        fields: { getTextInputValue: (id: string) => inputs[id] ?? '' }
    } as unknown as ModalSubmitInteraction<'cached'>;
}
function userSelect(customId: string, values: string[]): UserSelectMenuInteraction<'cached'> {
    return { customId, values } as unknown as UserSelectMenuInteraction<'cached'>;
}

// a moderation approve button carrying one field of every kind.
const Approve = new CustomId('approve')
    .snowflake('userId')
    .int('caseId')
    .bool('urgent')
    .oneOf('action', ['approve', 'deny'])
    .str('note');

@ButtonRoute(Approve)
class ApproveButton extends ButtonHandler<[typeof Approve]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
    read(): { userId: string; caseId: number; urgent: boolean; action: 'approve' | 'deny'; note: string } {
        return this.params;
    }
}

class Undecorated extends ButtonHandler<[typeof Approve]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
    read(): unknown {
        return this.params;
    }
}

// a pager with two routes on one message, dispatched by match().
const Page = new CustomId('page').int('index', 0, 50);
const Jump = new CustomId('jump').snowflake('messageId');

@ButtonRoute(Page, Jump)
class NavButtons extends ButtonHandler<[typeof Page, typeof Jump]> {
    public log = '';
    async execute(): Promise<void> {
        await this.match({
            page: (params) => {
                this.log = `page ${params.index}`;
            },
            jump: async (params) => {
                await Promise.resolve();
                this.log = `jump ${params.messageId}`;
            }
        });
    }
}

const Config = new CustomId('config').snowflake('guildId');

@ModalRoute(Config)
class ConfigModal extends ModalHandler<[typeof Config]> {
    public saved = '';
    execute(): Promise<void> {
        const { guildId } = this.params;
        this.saved = `${this.event.fields.getTextInputValue('name')}@${guildId}`;
        return Promise.resolve();
    }
}

const Assign = new CustomId('assign').snowflake('roleId');

@UserMenuRoute(Assign)
class AssignSelect extends UserMenuHandler<[typeof Assign]> {
    public summary = '';
    execute(): Promise<void> {
        const { roleId } = this.params;
        this.summary = `${this.event.values.length}->${roleId}`;
        return Promise.resolve();
    }
}

describe('this.params on a single-route handler', () => {
    it('decodes every field kind off the wire', () => {
        const wire = Approve.encode({ userId: USER, caseId: 42, urgent: true, action: 'deny', note: 'spam reports' });
        const handler = built(ApproveButton, button(wire), core, dispatch);
        expect(handler.read()).toEqual({
            userId: USER,
            caseId: 42,
            urgent: true,
            action: 'deny',
            note: 'spam reports'
        });
    });

    it('decodes once and reuses the cached result', () => {
        const wire = Approve.encode({ userId: USER, caseId: 1, urgent: false, action: 'approve', note: '' });
        const handler = built(ApproveButton, button(wire), core, dispatch);
        expect(handler.read()).toBe(handler.read());
    });

    it('throws StaleCustomId when the shape changed since the wire was minted', () => {
        const older = new CustomId('approve').snowflake('userId');
        const handler = built(ApproveButton, button(older.encode({ userId: USER })), core, dispatch);
        expect(denialNameFrom(() => handler.read())).toBe('StaleCustomId');
    });

    it('throws InvalidCustomId on a corrupt wire', () => {
        // appending a delimited piece pushes the field count past what the shape expects
        const wire = Approve.encode({ userId: USER, caseId: 1, urgent: false, action: 'approve', note: '' });
        const handler = built(ApproveButton, button(`${wire}\u{1F}JUNK`), core, dispatch);
        expect(denialNameFrom(() => handler.read())).toBe('InvalidCustomId');
    });

    it('throws MatchCaseMissing for a prototype-named prefix without a case', async () => {
        const Ctor = new CustomId('constructor').snowflake('userId');
        @ButtonRoute(Ctor)
        class WeirdButton extends ButtonHandler<[typeof Ctor]> {
            async execute(): Promise<void> {
                // justified: omit the prefix to test the runtime backstop
                await this.match({} as MatchCases<[typeof Ctor], undefined>);
            }
        }
        const handler = built(WeirdButton, button(Ctor.encode({ userId: USER })), core, dispatch);
        await expect(handler.execute()).rejects.toMatchObject({
            code: SeedcordErrorCode.MatchCaseMissing
        });
    });

    it('throws when the handler is missing its route decorator', () => {
        const handler = built(Undecorated, button('approveXyz:'), core, dispatch);
        expect(() => handler.read()).toThrow(/route decorator/);
    });

    it('throws InvalidCustomId when no registered route owns the wire', () => {
        const stranger = new CustomId('stranger').snowflake('x');
        const handler = built(ApproveButton, button(stranger.encode({ x: USER })), core, dispatch);
        expect(denialNameFrom(() => handler.read())).toBe('InvalidCustomId');
    });
});

describe('this.match on a multi-route handler', () => {
    it('runs the sync case of the route the wire was minted from', async () => {
        const handler = built(NavButtons, button(Page.encode({ index: 7 })), core, dispatch);
        await handler.execute();
        expect(handler.log).toBe('page 7');
    });

    it('runs the async case of the other route', async () => {
        const handler = built(NavButtons, button(Jump.encode({ messageId: MSG })), core, dispatch);
        await handler.execute();
        expect(handler.log).toBe(`jump ${MSG}`);
    });
});

describe('modal and select handlers decode this.params alongside their event data', () => {
    it('modal reads this.params and the submitted inputs', async () => {
        const handler = built(
            ConfigModal,
            modal(Config.encode({ guildId: GUILD }), { name: 'My Server' }),
            core,
            dispatch
        );
        await handler.execute();
        expect(handler.saved).toBe(`My Server@${GUILD}`);
    });

    it('select reads this.params and the chosen values', async () => {
        const handler = built(
            AssignSelect,
            userSelect(Assign.encode({ roleId: ROLE }), ['1', '2', '3']),
            core,
            dispatch
        );
        await handler.execute();
        expect(handler.summary).toBe(`3->${ROLE}`);
    });
});

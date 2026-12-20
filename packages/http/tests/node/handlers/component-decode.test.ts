import { CustomId, Notice } from '@seedcord/core';
import { DispatchContext } from '@seedcord/core/internal';
import { isSeedcordError, SeedcordErrorCode } from '@seedcord/errors';
import { HostReader } from '@seedcord/types/internal';
import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import { httpReader } from '#handlers/httpReader';
import { ButtonHandler } from '#handlers/interaction/components/ButtonHandler';
import { MenuActionItemHandler } from '#handlers/interaction/components/MenuActionItemHandler';
import { ModalHandler } from '#handlers/interaction/components/ModalHandler';
import { UserMenuHandler } from '#handlers/interaction/components/SelectMenuHandler';
import { ButtonRoute, ModalRoute, MenuActionItemRoute, UserMenuRoute } from '#src/index';
import { built } from '#tests/helpers/built';

import type { Core } from '#interfaces/Core';
import type { MatchCases } from '@seedcord/core/internal';
import type {
    APIMessageComponentButtonInteraction,
    APIMessageComponentMenuActionItemInteraction,
    APIMessageComponentSelectMenuInteraction,
    APIMessageUserSelectInteractionData,
    APIModalSubmitInteraction,
    Snowflake
} from 'discord-api-types/v10';

const dispatch = new DispatchContext('slash', 'probe');

type UserSelectEvent = APIMessageComponentSelectMenuInteraction & { data: APIMessageUserSelectInteractionData };

const ApproveId = new CustomId('approve').snowflake('userId');
const RejectId = new CustomId('reject').snowflake('userId');
const AssignId = new CustomId('assign').snowflake('roleId');
const ConfigId = new CustomId('config').str('name');
const ArchiveId = new CustomId('archive').snowflake('threadId');

// justified: the decode path reads only data.custom_id (and data.values on selects)
function buttonEvent(customId: string): APIMessageComponentButtonInteraction {
    return {
        application_id: 'app-1',
        id: 'int-1',
        token: 'tok',
        type: 3,
        data: { component_type: 2, custom_id: customId }
    } as unknown as APIMessageComponentButtonInteraction;
}

function selectEvent(customId: string, values: string[]): UserSelectEvent {
    return {
        application_id: 'app-1',
        id: 'int-1',
        token: 'tok',
        type: 3,
        data: { component_type: 5, custom_id: customId, values }
    } as unknown as UserSelectEvent;
}

function menuActionItemEvent(customId: string): APIMessageComponentMenuActionItemInteraction {
    return {
        application_id: 'app-1',
        id: 'int-1',
        token: 'tok',
        type: 3,
        data: { component_type: 26, custom_id: customId }
    } as unknown as APIMessageComponentMenuActionItemInteraction;
}

function modalEvent(customId: string): APIModalSubmitInteraction {
    return {
        application_id: 'app-1',
        id: 'int-1',
        token: 'tok',
        type: 5,
        data: { custom_id: customId, components: [] }
    } as unknown as APIModalSubmitInteraction;
}

// justified: the decode path never reaches core
const core = { [HostReader]: httpReader } as unknown as Core;

// runs fn, asserts it threw a Notice, and returns the concrete notice's constructor name
function noticeNameFrom(fn: () => unknown): string {
    try {
        fn();
    } catch (error) {
        expect(error).toBeInstanceOf(Notice);
        return (error as Notice).constructor.name;
    }
    throw new Error('expected a Notice');
}

describe('button decode', () => {
    it('decodes params for a single registered def', async () => {
        let seen: string | null = null;
        @ButtonRoute(ApproveId)
        class Approve extends ButtonHandler<[typeof ApproveId]> {
            async execute(): Promise<void> {
                expectTypeOf(this.params).toEqualTypeOf<{ userId: string }>();
                seen = this.params.userId;
                await Promise.resolve();
            }
        }

        await built(Approve, buttonEvent(ApproveId.encode({ userId: '853472916483920128' })), core, dispatch).execute();

        expect(seen).toBe('853472916483920128');
    });

    it('dispatches the case for the minted route on a multi-def handler', async () => {
        @ButtonRoute(ApproveId, RejectId)
        class Review extends ButtonHandler<[typeof ApproveId, typeof RejectId]> {
            execute(): Promise<void> {
                expectTypeOf(this.params).toBeNever();
                return Promise.resolve();
            }

            run(): Promise<string> {
                return this.match({
                    approve: ({ userId }) => `approved ${userId}`,
                    reject: ({ userId }) => `rejected ${userId}`
                });
            }

            async runMixed(): Promise<void> {
                const result = await this.match({ approve: () => 'approved', reject: () => 1 });
                expectTypeOf(result).toEqualTypeOf<string | number>();
            }
        }

        const wire = RejectId.encode({ userId: '42' });
        await expect(built(Review, buttonEvent(wire), core, dispatch).run()).resolves.toBe('rejected 42');
    });

    it('throws MatchCaseMissing when the minted route lacks a case', async () => {
        @ButtonRoute(ApproveId, RejectId)
        class Review extends ButtonHandler<[typeof ApproveId, typeof RejectId]> {
            async execute(): Promise<void> {
                // justified: the cases omit 'reject' to reach the runtime backstop the type layer forbids
                const cases = { approve: () => undefined } as unknown as MatchCases<
                    [typeof ApproveId, typeof RejectId],
                    undefined
                >;
                await this.match(cases);
            }
        }

        const wire = RejectId.encode({ userId: '42' });
        await expect(built(Review, buttonEvent(wire), core, dispatch).execute()).rejects.toSatisfy((e: unknown) =>
            isSeedcordError(e, 'SeedcordTypeError', SeedcordErrorCode.MatchCaseMissing)
        );
    });

    it('decodes once and reuses the cached result', async () => {
        let first: unknown;
        let second: unknown;
        @ButtonRoute(ApproveId)
        class Approve extends ButtonHandler<[typeof ApproveId]> {
            execute(): Promise<void> {
                first = this.params;
                second = this.params;
                return Promise.resolve();
            }
        }

        await built(Approve, buttonEvent(ApproveId.encode({ userId: '7' })), core, dispatch).execute();

        expect(first).toBe(second);
    });

    it('refuses a wire minted from an older shape with StaleCustomId', () => {
        const OldApprove = new CustomId('approve').snowflake('userId');
        const NewApprove = new CustomId('approve').snowflake('userId').str('reason');
        @ButtonRoute(NewApprove)
        class Approve extends ButtonHandler<[typeof NewApprove]> {
            execute(): Promise<void> {
                void this.params;
                return Promise.resolve();
            }
        }

        expect(
            noticeNameFrom(() =>
                built(Approve, buttonEvent(OldApprove.encode({ userId: '1' })), core, dispatch).execute()
            )
        ).toBe('StaleCustomId');
    });

    it('refuses a corrupt wire with InvalidCustomId', () => {
        @ButtonRoute(ApproveId)
        class Approve extends ButtonHandler<[typeof ApproveId]> {
            execute(): Promise<void> {
                void this.params;
                return Promise.resolve();
            }
        }

        const wire = `${ApproveId.encode({ userId: '1' })}\u{1F}JUNK`;
        expect(noticeNameFrom(() => built(Approve, buttonEvent(wire), core, dispatch).execute())).toBe(
            'InvalidCustomId'
        );
    });

    it('throws MatchCaseMissing for a prototype-named prefix without a case', async () => {
        const Ctor = new CustomId('constructor').snowflake('userId');
        @ButtonRoute(Ctor)
        class Weird extends ButtonHandler<[typeof Ctor]> {
            async execute(): Promise<void> {
                // justified: omit the prefix to test the runtime backstop
                await this.match({} as MatchCases<[typeof Ctor], undefined>);
            }
        }

        await expect(
            built(Weird, buttonEvent(Ctor.encode({ userId: '1' })), core, dispatch).execute()
        ).rejects.toSatisfy((e: unknown) =>
            isSeedcordError(e, 'SeedcordTypeError', SeedcordErrorCode.MatchCaseMissing)
        );
    });

    it('throws CustomIdHandlerRouteMissing when the handler is missing its route decorator', () => {
        class Bare extends ButtonHandler<[typeof ApproveId]> {
            execute(): Promise<void> {
                void this.params;
                return Promise.resolve();
            }
        }

        let caught: unknown = null;
        try {
            void built(Bare, buttonEvent(ApproveId.encode({ userId: '1' })), core, dispatch).execute();
        } catch (error) {
            caught = error;
        }
        expect(isSeedcordError(caught, 'SeedcordTypeError', SeedcordErrorCode.CustomIdHandlerRouteMissing)).toBe(true);
    });
});

describe('select menu decode', () => {
    it('decodes params and narrows values for the declared kind', async () => {
        let role: string | null = null;
        let picked: readonly string[] = [];
        @UserMenuRoute(AssignId)
        class Assign extends UserMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                expectTypeOf(this.event.data.values).toEqualTypeOf<Snowflake[]>();
                role = this.params.roleId;
                picked = this.event.data.values;
                await Promise.resolve();
            }
        }

        await built(Assign, selectEvent(AssignId.encode({ roleId: '99' }), ['u1', 'u2']), core, dispatch).execute();

        expect(role).toBe('99');
        expect(picked).toEqual(['u1', 'u2']);
    });
});

describe('menu action item decode', () => {
    it('decodes params off the clicked item custom_id', async () => {
        let thread: string | null = null;
        @MenuActionItemRoute(ArchiveId)
        class Archive extends MenuActionItemHandler<[typeof ArchiveId]> {
            async execute(): Promise<void> {
                expectTypeOf(this.event).toEqualTypeOf<APIMessageComponentMenuActionItemInteraction>();
                thread = this.params.threadId;
                await Promise.resolve();
            }
        }

        await built(Archive, menuActionItemEvent(ArchiveId.encode({ threadId: '12' })), core, dispatch).execute();

        expect(thread).toBe('12');
    });
});

describe('modal decode', () => {
    it('decodes params off the modal custom_id', async () => {
        let name: string | null = null;
        @ModalRoute(ConfigId)
        class Config extends ModalHandler<[typeof ConfigId]> {
            async execute(): Promise<void> {
                name = this.params.name;
                await Promise.resolve();
            }
        }

        await built(Config, modalEvent(ConfigId.encode({ name: 'staging' })), core, dispatch).execute();

        expect(name).toBe('staging');
    });
});

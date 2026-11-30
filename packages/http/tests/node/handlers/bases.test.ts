import { TextDisplayBuilder } from '@discordjs/builders';
import { DispatchContext } from '@seedcord/core/internal';
import { isSeedcordError, SeedcordErrorCode } from '@seedcord/errors';
import { HostReader } from '@seedcord/types/internal';
import { describe, expect, it, vi } from 'vite-plus/test';

import { httpReader } from '#handlers/httpReader';
import { ButtonHandler } from '#handlers/interaction/components/ButtonHandler';
import { ModalHandler } from '#handlers/interaction/components/ModalHandler';
import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { built } from '#tests/helpers/built';
import { stubBus } from '#tests/helpers/fixtures';

import type { Core } from '#interfaces/Core';
import type { SentMessage } from '#reply/ReplySender';
import type { REST } from '@discordjs/rest';
import type {
    APIChatInputApplicationCommandInteraction,
    APIMessageComponentButtonInteraction,
    APIModalSubmitInteraction,
    APIUser
} from 'discord-api-types/v10';

const dispatch = new DispatchContext('slash', 'probe');

const CALLBACK_ROUTE = '/interactions/int-1/tok/callback';
const WEBHOOK_ROUTE = '/webhooks/app-1/tok';
const ORIGINAL_ROUTE = '/webhooks/app-1/tok/messages/@original';

const created = { id: 'm-1' };
const withResponse = { resource: { message: created } };

interface RestMock {
    post: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
}

function restMock(): RestMock {
    return {
        post: vi.fn().mockResolvedValue(withResponse),
        patch: vi.fn().mockResolvedValue(created),
        delete: vi.fn().mockResolvedValue(undefined)
    };
}

function coreWith(rest: RestMock): Core {
    // justified: the bases read core.rest and the bus
    return { rest: rest as unknown as REST, bus: stubBus(), [HostReader]: httpReader } as unknown as Core;
}

function baseEvent(): { application_id: string; id: string; token: string; type: number } {
    return { application_id: 'app-1', id: 'int-1', token: 'tok', type: 2 };
}

// justified: each fixture has only the app-id, id, and token the sender ref reads
function slashEvent(): APIChatInputApplicationCommandInteraction {
    return baseEvent() as unknown as APIChatInputApplicationCommandInteraction;
}
function buttonEvent(): APIMessageComponentButtonInteraction {
    return baseEvent() as unknown as APIMessageComponentButtonInteraction;
}
function modalEvent(extra: Record<string, unknown> = {}): APIModalSubmitInteraction {
    return { ...baseEvent(), ...extra } as unknown as APIModalSubmitInteraction;
}

const reply = { components: [new TextDisplayBuilder().setContent('hi')] };
const serialized = reply.components.map((c) => c.toJSON());

const modal = {
    toJSON: (): { title: string; custom_id: string; components: never[] } => ({
        title: 'x',
        custom_id: 'y',
        components: []
    })
};

class RejectsShowModalModalKindAt extends ModalHandler<never> {
    async execute(): Promise<void> {
        // @ts-expect-error a modal cannot open another modal
        await this.showModal(modal);
    }
}
void RejectsShowModalModalKindAt;

class KeepsShowModalComponentKinds extends ButtonHandler<never> {
    async execute(): Promise<void> {
        await this.showModal(modal);
    }
}
void KeepsShowModalComponentKinds;

describe('SlashHandler base', () => {
    class Ban extends SlashHandler<never> {
        async execute(): Promise<void> {
            await this.reply(reply);
        }
    }

    it('routes reply through the sender to a type 4 callback', async () => {
        const rest = restMock();

        await built(Ban, slashEvent(), coreWith(rest), dispatch).execute();

        const [route, options] = rest.post.mock.calls[0] as [string, { body: { type: number } }];
        expect(route).toBe(CALLBACK_ROUTE);
        expect(options.body.type).toBe(4);
    });

    it('exposes showModal on a non-modal repliable kind', async () => {
        class Open extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.showModal({ toJSON: () => ({ title: 'x', custom_id: 'y', components: [] }) });
            }
        }
        const rest = restMock();

        await built(Open, slashEvent(), coreWith(rest), dispatch).execute();

        const [, options] = rest.post.mock.calls[0] as [string, { body: { type: number } }];
        expect(options.body.type).toBe(9);
    });
});

describe('ButtonHandler base', () => {
    class Page extends ButtonHandler<never> {
        async execute(): Promise<void> {
            await this.update(reply);
        }
    }

    it('routes update through the sender to a type 7 callback', async () => {
        const rest = restMock();

        await built(Page, buttonEvent(), coreWith(rest), dispatch).execute();

        const [route, options] = rest.post.mock.calls[0] as [
            string,
            { body: { type: number; data: { components: unknown[] } } }
        ];
        expect(route).toBe(CALLBACK_ROUTE);
        expect(options.body.type).toBe(7);
        expect(options.body.data.components).toEqual(serialized);
    });
});

describe('ModalHandler base', () => {
    class Save extends ModalHandler<never> {
        async execute(): Promise<void> {
            await this.deferUpdate();
            await this.update(reply);
        }
    }

    it('deferUpdate then update PATCHes @original when the modal was opened from a message', async () => {
        const rest = restMock();
        const event = modalEvent({ message: { id: 'src-1' } });

        await built(Save, event, coreWith(rest), dispatch).execute();

        expect(rest.post.mock.calls[0]?.[1]).toMatchObject({ body: { type: 6 } });
        expect(rest.patch.mock.calls[0]?.[0]).toBe(ORIGINAL_ROUTE);
    });

    it('throws ReplyUpdateWithoutSource when the modal was opened from a command', async () => {
        const rest = restMock();

        await expect(built(Save, modalEvent(), coreWith(rest), dispatch).execute()).rejects.toSatisfy((e: unknown) =>
            isSeedcordError(e, 'SeedcordError', SeedcordErrorCode.ReplyUpdateWithoutSource)
        );
        expect(rest.post).not.toHaveBeenCalled();
    });
});

describe('base member delegation', () => {
    it('routes defer through the sender to a type 5 callback', async () => {
        class Wait extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.defer();
            }
        }
        const rest = restMock();

        await built(Wait, slashEvent(), coreWith(rest), dispatch).execute();

        const [route, options] = rest.post.mock.calls[0] as [string, { body: { type: number } }];
        expect(route).toBe(CALLBACK_ROUTE);
        expect(options.body.type).toBe(5);
    });

    it('routes followUp through the sender to the webhook route once acked', async () => {
        class After extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.reply(reply);
                await this.followUp(reply);
            }
        }
        const rest = restMock();

        await built(After, slashEvent(), coreWith(rest), dispatch).execute();

        expect(rest.post.mock.calls[1]?.[0]).toBe(WEBHOOK_ROUTE);
    });

    it('routes the bare edit through the sender to PATCH @original', async () => {
        class Fill extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.defer();
                await this.edit(reply);
            }
        }
        const rest = restMock();

        await built(Fill, slashEvent(), coreWith(rest), dispatch).execute();

        expect(rest.patch.mock.calls[0]?.[0]).toBe(ORIGINAL_ROUTE);
    });

    it('routes the targeted edit through the sender to the target message route', async () => {
        class Rewrite extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.reply(reply);
                const sent = await this.followUp('confirm?');
                await this.edit(sent, 'cancelled');
            }
        }
        const rest = restMock();
        rest.post.mockResolvedValueOnce(withResponse).mockResolvedValueOnce({ id: 'earlier-1' });

        await built(Rewrite, slashEvent(), coreWith(rest), dispatch).execute();

        expect(rest.patch.mock.calls[0]?.[0]).toBe(`${WEBHOOK_ROUTE}/messages/earlier-1`);
    });

    it('throws ReplyForeignEditTarget through the base for a message the interaction did not send', async () => {
        class Rewrite extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.reply(reply);
                // justified: only the id is read from the edit target
                await this.edit({ id: 'foreign-1' } as SentMessage, 'x');
            }
        }
        const rest = restMock();

        await expect(built(Rewrite, slashEvent(), coreWith(rest), dispatch).execute()).rejects.toSatisfy((e: unknown) =>
            isSeedcordError(e, 'SeedcordError', SeedcordErrorCode.ReplyForeignEditTarget)
        );
        expect(rest.patch).not.toHaveBeenCalled();
    });

    it('routes send through the sender to a type 4 callback on an unacked interaction', async () => {
        class Show extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.send(reply);
            }
        }
        const rest = restMock();

        await built(Show, slashEvent(), coreWith(rest), dispatch).execute();

        const [route, options] = rest.post.mock.calls[0] as [string, { body: { type: number } }];
        expect(route).toBe(CALLBACK_ROUTE);
        expect(options.body.type).toBe(4);
    });

    it('routes the bare delete through the sender to DELETE @original', async () => {
        class Remove extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.reply(reply);
                await this.delete();
            }
        }
        const rest = restMock();

        await built(Remove, slashEvent(), coreWith(rest), dispatch).execute();

        expect(rest.delete.mock.calls[0]?.[0]).toBe(ORIGINAL_ROUTE);
    });

    it('routes the targeted delete through the sender to the target message route', async () => {
        class Remove extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.reply(reply);
                const sent = await this.followUp('confirm?');
                await this.delete(sent);
            }
        }
        const rest = restMock();
        rest.post.mockResolvedValueOnce(withResponse).mockResolvedValueOnce({ id: 'earlier-1' });

        await built(Remove, slashEvent(), coreWith(rest), dispatch).execute();

        expect(rest.delete.mock.calls[0]?.[0]).toBe(`${WEBHOOK_ROUTE}/messages/earlier-1`);
    });
});

describe('this.user', () => {
    class WhoRan extends SlashHandler<never> {
        async execute(): Promise<void> {}
        public read(): APIUser {
            return this.user;
        }
    }

    it.each([
        { where: 'a guild', fields: { member: { user: { id: 'u-guild' } } }, id: 'u-guild' },
        { where: 'a DM', fields: { user: { id: 'u-dm' } }, id: 'u-dm' }
    ])('reads the user who sent the interaction in $where', ({ fields, id }) => {
        // justified: the getter reads only member and user off the payload
        const event = { ...baseEvent(), ...fields } as unknown as APIChatInputApplicationCommandInteraction;
        expect(built(WhoRan, event, coreWith(restMock()), dispatch).read().id).toBe(id);
    });
});

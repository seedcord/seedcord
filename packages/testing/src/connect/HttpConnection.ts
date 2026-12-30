import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { InteractionType } from 'discord-api-types/v10';

import type { Connection, WaitUntil } from './Connection';
import type { AnswersRequests, Signer } from './Signer';

// https://developers.cloudflare.com/workers/runtime-apis/context/#waituntil
const SECONDS_AFTER_RESPONSE = 30;

export interface HttpBot extends AnswersRequests, Partial<AsyncDisposable> {
    // an edge bot starts on its first request
    start?(): Promise<unknown>;
}

interface HttpConnectionOptions {
    readonly bot: HttpBot;
    readonly signer: Signer;
    // for work that Cloudflare would cancel
    readonly onLateWork: (error: Error) => void;
}

export class HttpConnection implements Connection {
    public readonly receivesEvents = false;

    constructor(private readonly options: HttpConnectionOptions) {}

    // Discord sends a ping when you save the endpoint's address
    public async start(waitUntil: WaitUntil): Promise<void> {
        await this.options.bot.start?.();
        await this.post('a ping', { type: InteractionType.Ping }, waitUntil);
    }

    public interaction(payload: object, waitUntil: WaitUntil): Promise<void> {
        return this.post('an interaction', payload, waitUntil);
    }

    // Discord only sends these over a gateway connection
    public event(): void {}

    public webhookEvent(payload: object, waitUntil: WaitUntil): Promise<void> {
        return this.post('a webhook event', payload, waitUntil);
    }

    public request(request: Request, waitUntil: WaitUntil): Promise<Response> {
        return this.answer('a request', waitUntil, (limited) =>
            this.options.bot.fetch(request, {}, { waitUntil: limited })
        );
    }

    public async stop(): Promise<void> {
        await this.options.bot[Symbol.asyncDispose]?.();
    }

    private post(what: string, payload: object, waitUntil: WaitUntil): Promise<void> {
        const { bot, signer } = this.options;
        return this.answer(what, waitUntil, (limited) => signer.post(bot, what, payload, limited));
    }

    private async answer<Result>(
        what: string,
        waitUntil: WaitUntil,
        send: (waitUntil: WaitUntil) => Promise<Result>
    ): Promise<Result> {
        const { bot, onLateWork } = this.options;
        const isOnWorkers = bot.start === undefined;
        if (!isOnWorkers) return await send(waitUntil);

        let cancelsAt = Infinity;
        const check = (): void => {
            if (Date.now() <= cancelsAt) return;
            cancelsAt = Infinity; // report each request once
            onLateWork(new SeedcordError(SeedcordErrorCode.TestingWorkCancelled, [what, SECONDS_AFTER_RESPONSE]));
        };
        const result = await send((work) => {
            waitUntil(work);
            work.then(check, check);
        });
        cancelsAt = Date.now() + SECONDS_AFTER_RESPONSE * 1000;
        return result;
    }
}

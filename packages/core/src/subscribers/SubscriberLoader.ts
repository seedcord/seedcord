import { paint } from '@seedcord/errors';
import { Envapter } from 'envapt';

import { FolderExports } from '#hmr/FolderExports';
import { SubscribeMetadataKey } from '#src/metadataKeys';
import { busLoggerOf } from '#subscribers/Bus';
import { Subscriber } from '#subscribers/index';
import {
    RegisterDefaults,
    RegisteredCount,
    RegisterSubscriber,
    UnregisterSubscriber,
    VerifyWebhooks
} from '#subscribers/slots';

import type { ContributionHost } from '#hmr/FolderExports';
import type { Initializeable } from '#src/plugin/Plugin';
import type { StoredSubscriberCtor, Bus } from '#subscribers/index';
import type { HmrAware, HmrUpdateEvent, SubscribersConfig } from '@seedcord/types';

export class SubscriberLoader implements Initializeable, HmrAware {
    private isInitialized = false;
    private readonly subscriberFiles: FolderExports<StoredSubscriberCtor>;

    constructor(
        private readonly bus: Bus,
        folder: SubscribersConfig | undefined,
        host: ContributionHost
    ) {
        this.subscriberFiles = new FolderExports({
            dir: folder?.path ?? null,
            is: this.isSubscriber.bind(this),
            register: (ctor) => this.bus[RegisterSubscriber](ctor),
            unregister: (ctor) => this.bus[UnregisterSubscriber](ctor),
            logger: busLoggerOf(this.bus),
            host
        });
    }

    /** @internal */
    public async init(): Promise<void> {
        if (this.isInitialized) return;
        this.isInitialized = true;

        this.bus[RegisterDefaults]();

        await this.subscriberFiles.load();
        busLoggerOf(this.bus).utils.list(
            [`${paint.iris.bold(this.bus[RegisteredCount])} subscribers`],
            paint.mint.bold('Loaded'),
            'debug'
        );

        if (!Envapter.isTest) await this.bus[VerifyWebhooks]();
    }

    /** @internal */
    public async onHmr(event: HmrUpdateEvent): Promise<void> {
        await this.subscriberFiles.handle(event);
    }

    private isSubscriber(value: unknown): value is StoredSubscriberCtor {
        if (typeof value !== 'function') return false;
        return value.prototype instanceof Subscriber && Reflect.hasMetadata(SubscribeMetadataKey, value);
    }
}

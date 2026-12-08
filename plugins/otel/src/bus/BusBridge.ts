import { context, SeverityNumber } from '@opentelemetry/api';
import { routeIdOf } from '@seedcord/core/internal';
import { keepDefined } from '@seedcord/utils';
import { errorReason } from '@seedcord/utils/internal';

import { errorTypeOf } from '#src/dispatch/markFailed';
import { ATTR, METRIC, SECONDS_BUCKETS } from '#src/plugin/names';

import type { OtelUserData } from '#src/plugin/OtelOptions';
import type { Counter, Histogram, Logger, Meter } from '@opentelemetry/api';
import type { CoreBase, SubscriptionData, SubscriptionKey } from '@seedcord/core';

type Bus = CoreBase['bus'];

interface Subscription {
    readonly on: (bus: Bus) => void;
    readonly off: (bus: Bus) => void;
}

function subscription<Key extends SubscriptionKey>(
    key: Key,
    listener: (data: SubscriptionData<Key>) => void
): Subscription {
    return { on: (bus) => bus.on(key, listener), off: (bus) => bus.off(key, listener) };
}

const toSeconds = (ms: number): number => ms / 1000;

// passed in because the global API would still reach a provider that the bot's own SDK registered
interface Outputs {
    readonly meter: Meter | undefined;
    readonly logger: Logger | undefined;
}

interface Fault {
    readonly error: unknown;
    readonly dispatchId: string | null;
    readonly origin: string | null;
    readonly userId: string | null;
    readonly guildId: string | null;
}

export class BusBridge implements Disposable {
    private readonly subscriptions: readonly Subscription[];
    private readonly faultCounter: Counter | undefined;
    private readonly logger: Logger | undefined;

    constructor(
        private readonly bus: Bus,
        { meter, logger }: Outputs,
        private readonly userData: OtelUserData | undefined,
        // seedcord can publish a fault after the dispatch ended, past the plugin's end-of-dispatch flush
        private readonly afterReport: () => void
    ) {
        this.logger = logger;
        this.faultCounter = meter?.createCounter(METRIC.faults);
        this.subscriptions = [...this.faults(), ...(meter === undefined ? [] : this.metrics(meter))];
        for (const entry of this.subscriptions) entry.on(bus);
    }

    public [Symbol.dispose](): void {
        for (const entry of this.subscriptions) entry.off(this.bus);
    }

    private faults(): Subscription[] {
        return [
            subscription('unknownException', (data) =>
                this.report({ ...data, userId: data.user?.id ?? null, guildId: data.guild?.id ?? null })
            ),
            subscription('handledException', (data) =>
                this.report({
                    ...data,
                    error: data.denial,
                    userId: data.source.userId,
                    guildId: data.source.guildId
                })
            ),
            subscription('unhandledInteractionError', ({ error }) => this.report(unattributed(error, null))),
            subscription('unhandledEventError', ({ error, name }) =>
                this.report(unattributed(error, routeIdOf('event', name)))
            )
        ];
    }

    private report(fault: Fault): void {
        const origin = keepDefined({ [ATTR.origin]: fault.origin });
        this.faultCounter?.add(1, { [ATTR.errorType]: errorTypeOf(fault.error), ...origin });

        // otel's spec deprecates span events in favor of logs
        this.logger?.emit({
            severityNumber: SeverityNumber.ERROR,
            severityText: 'ERROR',
            body: errorReason(fault.error),
            exception: fault.error,
            attributes: keepDefined({
                ...origin,
                [ATTR.dispatchId]: fault.dispatchId,
                [ATTR.userId]: this.userData?.userIds === true ? fault.userId : undefined,
                [ATTR.guildId]: this.userData?.guildIds === true ? fault.guildId : undefined
            }),
            context: context.active()
        });
        this.afterReport();
    }

    private metrics(meter: Meter): Subscription[] {
        const seconds = (name: string): Histogram =>
            meter.createHistogram(name, { unit: 's', advice: { explicitBucketBoundaries: SECONDS_BUCKETS } });
        const inFlight = meter.createUpDownCounter(METRIC.dispatchInFlight);
        const dispatchDuration = seconds(METRIC.dispatchDuration);
        const queued = seconds(METRIC.dispatchQueued);
        const received = meter.createCounter(METRIC.interactionsReceived);
        const responseDuration = seconds(METRIC.responseDuration);
        const eventDuration = seconds(METRIC.eventDuration);
        const eventHandlers = meter.createCounter(METRIC.eventHandlers);
        const rateLimited = meter.createCounter(METRIC.restRateLimited);

        return [
            subscription('interactionDispatching', () => inFlight.add(1)),
            subscription('eventDispatching', () => inFlight.add(1)),
            subscription('interactionDispatched', (data) => {
                inFlight.add(-1);
                const attributes = {
                    [ATTR.route]: data.routeId,
                    [ATTR.interactionKind]: data.kind,
                    [ATTR.outcome]: data.outcome,
                    [ATTR.fallback]: data.fallback
                };
                dispatchDuration.record(toSeconds(data.durationMs), attributes);
                // a host clock behind Discord's makes this negative, and otel warns on every negative value
                if (data.queuedMs >= 0) queued.record(toSeconds(data.queuedMs), attributes);
            }),
            subscription('eventDispatched', (data) => {
                inFlight.add(-1);
                eventDuration.record(toSeconds(data.durationMs), {
                    [ATTR.eventName]: data.name,
                    [ATTR.outcome]: data.outcome
                });
                for (const { handler, outcome } of data.handlers) {
                    eventHandlers.add(1, { [ATTR.handler]: handler, [ATTR.outcome]: outcome });
                }
            }),
            subscription('anyInteraction', () => received.add(1)),
            subscription('rateLimited', ({ route }) => rateLimited.add(1, { [ATTR.restRoute]: route })),
            subscription('responseAttempted', (data) =>
                responseDuration.record(toSeconds(data.durationMs), {
                    [ATTR.responseMethod]: data.method,
                    [ATTR.outcome]: data.outcome
                })
            )
        ];
    }
}

function unattributed(error: unknown, origin: string | null): Fault {
    return { error, origin, dispatchId: null, userId: null, guildId: null };
}

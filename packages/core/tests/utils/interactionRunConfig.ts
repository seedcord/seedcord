import { Logger } from '@seedcord/logger';

import { DispatchContext } from '#src/dispatch/DispatchContext';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { InteractionRunConfig } from '#src/dispatch/InteractionRun';
import type { InteractionKind } from '#src/metadataKeys';

export function interactionRunConfig(
    kind: InteractionKind,
    HandlerCtor: InteractionRunConfig['HandlerCtor'],
    target: InteractionRunConfig['target'],
    core: CoreBase = new TestPluginHost()
): InteractionRunConfig {
    return {
        dispatch: new DispatchContext(kind, 'probe'),
        core,
        HandlerCtor,
        logger: new Logger('Test'),
        interactionId: 'i1',
        origin: { userId: 'u1', guildId: null, channelId: null, userLocale: null, guildLocale: null },
        customId: null,
        target,
        faultDetails: () => ({
            origin: 'probe',
            source: null,
            guild: undefined,
            user: undefined,
            metadata: {}
        })
    };
}

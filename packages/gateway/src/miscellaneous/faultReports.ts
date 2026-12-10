import { faultActors, interactionFaultSource } from '@seedcord/core/internal';

import type { ValidInteractionTypes } from '#src/handlers/interactionTypes';
import type { FaultDetails, InteractionDispatch } from '@seedcord/core/internal';

export function interactionFaultReport(
    interaction: ValidInteractionTypes,
    dispatch: InteractionDispatch
): FaultDetails {
    return {
        origin: dispatch.routeId,
        source: interactionFaultSource(dispatch, {
            customId: 'customId' in interaction ? interaction.customId : null,
            userId: interaction.user.id,
            guildId: interaction.guildId,
            channelId: interaction.channelId,
            interactionId: interaction.id,
            raw: interaction
        }),
        ...faultActors(interaction.guild, interaction.user),
        metadata: interaction
    };
}

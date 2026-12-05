import { Box, Text } from 'ink';
import React from 'react';

import { ui } from '#ui/palette';
import { CHANGE_NEEDS } from '#ui/stores/changeNeeds';

import type { ChangeNeeds } from '#ui/stores/changeNeeds';
import type { ReactElement } from 'react';

export function ChangeNeedsCard({ needs }: { needs: ChangeNeeds }): ReactElement {
    const { title, reason, key, after } = CHANGE_NEEDS[needs];
    return (
        <Box borderStyle="round" borderColor={ui.warn} flexDirection="column" paddingX={1}>
            <Text color={ui.warn} bold>
                {title}
            </Text>
            <Text>
                {reason} Press{' '}
                <Text color={ui.warn} bold>
                    {key}
                </Text>{' '}
                {after}
            </Text>
        </Box>
    );
}

import { Box, Text } from 'ink';
import React from 'react';

import { ui } from '#ui/palette';

import type { DevState } from '#ui/stores/DevStore';
import type { ReactElement } from 'react';

type ChangeNeeds = NonNullable<DevState['changeNeeds']>;

const CHANGE_NEEDS = {
    restart: { title: 'Restart required', reason: 'A change needs a full restart.', key: 'r', after: 'to restart' },
    quit: {
        title: 'Quit required',
        reason: 'A change needs a new seedcord dev process.',
        key: 'q',
        after: 'to quit, then run seedcord dev again'
    }
} as const satisfies Record<ChangeNeeds, { title: string; reason: string; key: string; after: string }>;

export function pressFor(needs: ChangeNeeds): string {
    const { key, after } = CHANGE_NEEDS[needs];
    return `press ${key} ${after}`;
}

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

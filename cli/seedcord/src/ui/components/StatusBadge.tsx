import { Text } from 'ink';
import React from 'react';

import { badgeOf, isStreaming } from '#ui/stores/devPhase';

import { BlinkDot } from './primitives/BlinkDot';
import { Spinner } from './primitives/Spinner';

import type { PhaseMeta } from '#ui/stores/devPhase';
import type { DevState } from '#ui/stores/DevStore';
import type { ReactElement } from 'react';

interface StatusBadgeProps {
    readonly state: Pick<DevState, 'phase' | 'changeNeeds'>;
    readonly glyph?: 'phase' | 'live';
    readonly animate?: boolean;
}

interface GlyphProps {
    readonly meta: PhaseMeta;
    readonly streaming: boolean;
    readonly glyph: NonNullable<StatusBadgeProps['glyph']>;
    readonly animate: boolean;
}

function Glyph({ meta, streaming, glyph, animate }: GlyphProps): ReactElement {
    if (glyph === 'live') return streaming ? <BlinkDot animate={animate} /> : <Text>{meta.icon}</Text>;
    if (meta.kind === 'spinner') return <Spinner type="balloon2" />;
    // the arc runs for as long as the bot does
    if (meta.kind === 'arc' && animate) return <Spinner type="toggle4" />;
    return <Text>{meta.icon}</Text>;
}

export function StatusBadge({ state, glyph = 'phase', animate = true }: StatusBadgeProps): ReactElement {
    const meta = badgeOf(state);
    return (
        <Text color={meta.color} bold>
            <Glyph meta={meta} streaming={isStreaming(state.phase)} glyph={glyph} animate={animate} /> {meta.label}
        </Text>
    );
}

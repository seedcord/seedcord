'use client';

import { Slot } from '@radix-ui/react-slot';
import { cn } from 'cn';

import { ariaKeyshortcuts, HotkeyKeys } from './HotkeyKeys';
import { useIsMac } from './lib/useIsMac';
import { Tooltip } from './Tooltip';

import type { HotkeySpec } from './lib/useHotkeys';
import type { ReactElement } from 'react';

export interface HotkeyHintProps {
    hotkey: HotkeySpec;
    children: ReactElement;
    keysFirst?: boolean;
}

export function HotkeyHint({ hotkey, children, keysFirst = false }: HotkeyHintProps): ReactElement {
    const isMac = useIsMac();

    return (
        <Tooltip
            content={
                <span className={cn('flex items-center gap-2', keysFirst && 'flex-row-reverse')}>
                    {hotkey.description}
                    <HotkeyKeys hotkey={hotkey} isMac={isMac} size="sm" />
                </span>
            }
        >
            <Slot aria-keyshortcuts={ariaKeyshortcuts([hotkey], isMac)}>{children}</Slot>
        </Tooltip>
    );
}

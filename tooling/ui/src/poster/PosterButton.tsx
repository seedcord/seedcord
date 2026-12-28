import { Slot } from '@radix-ui/react-slot';
import { cn } from 'cn';

import { pressable } from '#src/lib/press';
import { tw } from '#src/lib/tw';

import type { ReactElement } from 'react';
import type { ExcludeStrict } from 'type-fest';

// the button translates over a fixed socket sibling.
const slide = cn(
    'motion-safe:translate-(--poster-press)',
    'motion-safe:hover:translate-0.5',
    'motion-safe:active:translate-1.5'
);
// two text buttons fit on one row on a phone because md and lg share this padding there
const PHONE_TEXT = tw`px-4 py-2.5 text-base`;
const SOCKET_SIZES = {
    md: cn(PHONE_TEXT, 'sm:px-7 sm:py-3 sm:text-lg'),
    lg: cn(PHONE_TEXT, 'sm:px-9 sm:py-4 sm:text-xl'),
    icon: tw`size-(--poster-icon-size)`
} as const;

const VARIANTS = {
    solid: {
        socket: 'bg-(--poster-socket)',
        button: 'border-3 border-(--poster-rule) bg-(--flesh-deep) text-(--pith)'
    },
    outline: {
        socket: 'bg-(--poster-socket)',
        button: 'border-3 border-(--poster-rule) bg-(--poster-button) text-(--text)'
    },
    ink: {
        socket: null,
        button: 'font-mono-code bg-(--poster-chip) px-3 py-1.5 text-sm text-(--pith) hover:bg-(--flesh-deep)'
    }
} as const;

interface PosterButtonBase {
    className?: string;
    wrapperClassName?: string;
    // the link to style. each site passes its own link component
    children: ReactElement;
}

// ink doesn't take a size because it sets its own padding in VARIANTS
type PosterButtonProps = PosterButtonBase &
    (
        | { variant?: ExcludeStrict<keyof typeof VARIANTS, 'ink'>; size?: keyof typeof SOCKET_SIZES }
        | { variant: 'ink'; size?: never }
    );

export function PosterButton({
    variant = 'solid',
    size = 'md',
    className,
    wrapperClassName,
    children
}: PosterButtonProps): ReactElement {
    const { socket, button } = VARIANTS[variant];
    return (
        <span className={cn('relative inline-flex', wrapperClassName)}>
            {socket ? (
                <span
                    aria-hidden
                    className={cn(
                        'pointer-events-none absolute inset-0 translate-(--poster-socket-offset) rounded-sm',
                        socket
                    )}
                />
            ) : null}
            <Slot
                className={cn(
                    'relative inline-flex items-center justify-center gap-2 rounded-sm font-semibold',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rind)',
                    button,
                    socket
                        ? cn(
                              'transition-[translate,background-color] duration-150 ease-out',
                              slide,
                              'font-display',
                              SOCKET_SIZES[size]
                          )
                        : pressable,
                    className
                )}
            >
                {children}
            </Slot>
        </span>
    );
}

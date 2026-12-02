import { cn } from '@seedcord/ui';

import { MarqueeStrip } from '#components/home/MarqueeStrip';

import type { ReactNode } from 'react';

function Track({ items }: { items: readonly string[] }): ReactNode {
    return (
        <ul className={cn('flex shrink-0 items-center')}>
            {items.map((feature, i) => (
                <li key={feature} className={cn('flex items-center')}>
                    <span className={cn('px-6 whitespace-nowrap')}>{feature}</span>
                    <span
                        aria-hidden
                        className={cn('size-1.5 shrink-0 rounded-full', i % 2 === 0 ? 'bg-(--rind)' : 'bg-(--flesh)')}
                    />
                </li>
            ))}
        </ul>
    );
}

export function FeatureMarquee({ items }: { items: readonly string[] }): ReactNode {
    return (
        // a border-b on the hero shows a light seam at fractional heights
        <div
            className={cn(
                'marquee-frame overflow-hidden border-t-[3px] border-(--seed-dark) bg-(--seed-dark) text-(--pith)'
            )}
        >
            <MarqueeStrip>
                <Track items={items} />
                <span aria-hidden className={cn('marquee-copy flex')}>
                    <Track items={items} />
                </span>
            </MarqueeStrip>
        </div>
    );
}

import { cn } from 'cn';

import { tw } from '#src/lib/tw';

import type { ReactNode } from 'react';

export type PosterGround = 'pith' | 'rind' | 'flesh' | 'ink';

// cn groups text-[<length>] with leading-* since text-lg/7 sets both. composing a size
// onto a shared base through cn() loses the leading. each size keeps its own complete string.
export const SECTION_HEADING = tw`font-display text-[clamp(2.2rem,4.6vw,3.6rem)] leading-[0.95] font-semibold tracking-tight`;
export const SECTION_HEADING_LG = tw`font-display text-[clamp(2.6rem,6vw,5rem)] leading-[0.95] font-semibold tracking-tight`;

const GROUND: Record<PosterGround, string> = {
    pith: tw`bg-(--bg) text-(--text)`,
    rind: tw`bg-(--poster-band-rind) text-(--pith)`,
    flesh: tw`bg-(--poster-band-flesh) text-(--pith)`,
    // the negative margin puts this top border over the previous section's border because that one is dark in light mode
    ink: tw`poster-on-dark relative -mt-0.75 border-t-[3px] border-t-(--poster-rule) border-b-(--poster-panel) bg-(--poster-panel) text-(--pith)`
};

const AFTER_INK = tw`[[data-ground=ink]+&]:border-t-[3px] [[data-ground=ink]+&]:border-t-(--poster-rule-pith)`;

export function PosterSection({
    ground,
    className,
    children
}: {
    ground: PosterGround;
    className?: string;
    children: ReactNode;
}): ReactNode {
    // the footer draws the rule under the last section
    return (
        <section
            data-ground={ground}
            className={cn('border-b-[3px] border-(--poster-rule) last:border-b-0', AFTER_INK, GROUND[ground])}
        >
            <div className={cn('mx-auto max-w-(--shell-max) px-5 py-14 lg:py-20', className)}>{children}</div>
        </section>
    );
}

import { cn, Icon, PosterSection, SECTION_HEADING, tw } from '@seedcord/ui';

import { SiteLink } from '#components/ui/SiteLink';
import { FEATURE_GROUPS } from '#lib/featureGroups';

import type { Accent, FeatureGroup, FeatureRow } from '#lib/featureGroups';
import type { ReactNode } from 'react';

const ACCENT_TEXT: Record<Accent, string> = {
    flesh: tw`text-(--flesh-deep)`,
    rind: tw`text-(--rind-deep)`
};

// the faint underline marks each label as a link before a tap because phones don't hover
const ACCENT_UNDERLINE: Record<Accent, string> = {
    flesh: tw`decoration-(--flesh-deep)/30 group-hover:decoration-(--flesh-deep)`,
    rind: tw`decoration-(--rind-deep)/30 group-hover:decoration-(--rind-deep)`
};

const ICON = tw`mt-0.5 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-safe:group-hover:rotate-12`;
const LABEL = tw`font-mono-code font-semibold text-(--seed-dark) underline underline-offset-4 transition-colors`;

function FeatureLink({ row, accent }: { row: FeatureRow; accent: Accent }): ReactNode {
    return (
        <SiteLink href={row.href} className={cn('group flex items-start gap-3 py-2')}>
            <Icon icon={row.icon} size={20} className={cn(ICON, ACCENT_TEXT[accent])} />
            <div className={cn('min-w-0')}>
                <p className={cn(LABEL, ACCENT_UNDERLINE[accent])}>{row.label}</p>
                <p className={cn('text-sm text-(--seed-dark)/70')}>{row.gloss}</p>
            </div>
        </SiteLink>
    );
}

function FeatureGroupBlock({ group }: { group: FeatureGroup }): ReactNode {
    return (
        <div className={cn('border-t border-(--seed-dark)/10 p-5 first:border-t-0 sm:p-6')}>
            <h3 className={cn('font-display mb-3 text-2xl font-semibold tracking-tight', ACCENT_TEXT[group.accent])}>
                {group.area}
            </h3>
            <div className={cn('grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3')}>
                {group.rows.map((row) => (
                    <FeatureLink key={row.label} row={row} accent={group.accent} />
                ))}
            </div>
        </div>
    );
}

export function FeatureGrid(): ReactNode {
    return (
        <PosterSection ground="pith">
            <h2 className={cn(SECTION_HEADING)}>
                It all comes <span className={cn('text-(--flesh-deep)')}>built in.</span>
            </h2>
            <div className={cn('mt-10 blk rounded-sm bg-(--pith) rule')}>
                {FEATURE_GROUPS.map((group) => (
                    <FeatureGroupBlock key={group.area} group={group} />
                ))}
            </div>
        </PosterSection>
    );
}

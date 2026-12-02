import { PRODUCTION_SITES } from '@seedcord/brand';
import { cn, PosterButton } from '@seedcord/ui';
import { Materwelon } from '@seedcord/ui/Materwelon';

import { HeroStart } from '#components/home/HeroStart';
import { SiteLink } from '#components/ui/SiteLink';
import { GUIDE_URL } from '#lib/site';

import type { ReactNode } from 'react';

export function Hero(): ReactNode {
    return (
        <section className={cn('relative overflow-hidden bg-(--pith)')}>
            <div
                className={cn(
                    'mx-auto grid max-w-(--shell-max) items-center gap-x-8 gap-y-6 px-5 py-12 lg:grid-cols-[1.05fr_0.95fr] lg:py-16'
                )}
            >
                <h1
                    className={cn(
                        'font-display text-[clamp(2.9rem,7vw,5.75rem)] leading-[0.94] font-semibold tracking-tight text-balance text-(--seed-dark) max-sm:text-[10.5vw] lg:col-span-2'
                    )}
                >
                    The whole Discord bot, <br className={cn('max-lg:hidden')} />
                    <span className={cn('text-(--rind-deep)')}>typed</span>{' '}
                    <span className={cn('whitespace-nowrap')}>
                        <span className={cn('text-(--flesh-deep)')}>end to end</span>.
                    </span>
                </h1>
                <div className={cn('relative z-10 lg:self-start')}>
                    <p
                        className={cn(
                            'font-display max-w-xl text-xl/tight font-semibold text-pretty text-(--seed-dark) sm:text-2xl/tight md:text-3xl'
                        )}
                    >
                        Easy to write correctly,{' '}
                        <span className={cn('whitespace-nowrap text-(--rind-deep)')}>by hand</span> or with{' '}
                        <span className={cn('whitespace-nowrap text-(--flesh-deep)')}>your coding agent</span>.
                    </p>
                    <p className={cn('mt-5 max-w-xl text-lg/snug font-medium text-(--seed-dark)/85 md:text-xl')}>
                        <span className={cn('font-semibold text-(--seed-dark)')}>
                            A TypeScript framework and library for gateway and http Discord bots.{' '}
                        </span>
                        A wrong route or option name is a compile error, before the bot ever connects. Every command,
                        button, and event goes to a class you write, with reusable checks, any Vite plugin, hot reload,
                        and a lot more built in.
                    </p>
                    <HeroStart />
                    <div className={cn('mt-3 flex flex-wrap items-center gap-3')}>
                        <PosterButton variant="solid">
                            <SiteLink href={GUIDE_URL}>Get started</SiteLink>
                        </PosterButton>
                        <PosterButton variant="outline">
                            <SiteLink href={PRODUCTION_SITES.docs.url}>Browse the docs</SiteLink>
                        </PosterButton>
                    </div>
                </div>

                <div className={cn('relative hidden items-center justify-center lg:flex lg:h-124')}>
                    {/* deeper green so the green in the materwelon doesn't blend with that square in the back */}
                    <div className={cn('absolute top-6 right-0 blk size-[78%] rounded-sm bg-(--rind-deep)')} />
                    <Materwelon className={cn('drop-shadow-mark-lg relative z-10 w-[84%] max-w-124')} />
                </div>
            </div>
        </section>
    );
}

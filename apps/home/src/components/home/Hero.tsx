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
                    'mx-auto grid max-w-(--shell-max) items-center gap-x-8 gap-y-6 px-5 py-12 lg:grid-cols-[1.15fr_0.85fr] lg:py-16',
                    '[--hero-h1:clamp(2.9rem,7vw,5.75rem)] [--hero-line:calc(var(--hero-h1)*0.94)] max-sm:[--hero-h1:10.5vw]'
                )}
            >
                <div
                    className={cn(
                        'font-mono-code hidden items-center gap-2 justify-self-start rounded-sm bg-(--seed-dark) px-3 py-1.5 text-sm font-semibold text-(--pith) sm:inline-flex lg:col-span-2'
                    )}
                >
                    typescript · gateway/http framework and library
                </div>
                <h1
                    className={cn(
                        'font-display text-(length:--hero-h1) leading-(--hero-line) font-semibold tracking-tight text-balance text-(--seed-dark) lg:col-span-2'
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
                        <span className={cn('font-semibold text-(--seed-dark) sm:hidden')}>
                            A TypeScript framework and library for gateway and http Discord bots.{' '}
                        </span>
                        A wrong route or option name is a compile error. Every command, component, and event goes to a
                        class you write. Checks, Vite plugins, hot reload, and lots more come built in.
                    </p>
                    <HeroStart />
                    <div className={cn('mt-3 flex flex-wrap items-center gap-3')}>
                        <PosterButton variant="solid" size="lg">
                            <SiteLink href={GUIDE_URL}>Get started</SiteLink>
                        </PosterButton>
                        <PosterButton variant="outline" size="lg">
                            <SiteLink href={PRODUCTION_SITES.docs.url}>Browse the docs</SiteLink>
                        </PosterButton>
                    </div>
                </div>

                {/* the negative margin lifts the logo up beside the h1's last line. 3rem puts the square against the comma in "bot," */}
                <div
                    className={cn(
                        '@container-size relative hidden lg:-mt-[calc(var(--hero-line)+2rem)] lg:block lg:self-stretch',
                        // ends the shadow level with the button sockets. 0.5rem is how far PosterButton moves them down
                        '[--logo-bottom:calc(var(--blk-offset)-0.5rem)] [--logo-ratio:400/387]'
                    )}
                >
                    {/* sized from the column height so its bottom follows the buttons at every width.
                        any wider than 85% and the materwelon covers the text at 1024px */}
                    <div
                        className={cn(
                            'absolute right-0 bottom-(--logo-bottom) aspect-(--logo-ratio)',
                            'w-[min(85cqw,calc((100cqh-1.5rem-var(--logo-bottom))*var(--logo-ratio)))]'
                        )}
                    >
                        {/* deeper green so the green in the materwelon doesn't blend with that square in the back */}
                        <div className={cn('absolute inset-0 blk rounded-sm bg-(--rind-deep)')} />
                        <Materwelon
                            className={cn('drop-shadow-mark-lg absolute top-[11%] left-[-15.5%] z-10 w-[108%]')}
                        />
                    </div>
                </div>
            </div>
        </section>
    );
}

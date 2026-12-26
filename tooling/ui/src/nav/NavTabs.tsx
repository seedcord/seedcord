'use client';

import { cn } from 'cn';
import { LayoutGroup, m, useReducedMotion } from 'motion/react';
import { useId } from 'react';

import { layoutSpring } from '#src/lib/motion';
import { PlainLink } from '#src/lib/navLink';

import type { NavLinkComponent } from '#src/lib/navLink';
import type { ReactElement } from 'react';

export interface NavTabItem {
    label: string;
    href: string;
}

const tabClassName = cn(
    'relative inline-flex items-center px-3 py-2.5 text-[12.5px] font-semibold whitespace-nowrap',
    'transition-colors duration-150 ease-out',
    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus-outline-b)'
);

function isActive(href: string, current: string): boolean {
    if (href === '/') return current === '/';
    return current === href || current.startsWith(`${href}/`);
}

export interface NavTabsProps {
    items: readonly NavTabItem[];
    activeHref: string;
    linkAs?: NavLinkComponent | undefined;
    className?: string | undefined;
}

export function NavTabs({ items, activeHref, linkAs, className }: NavTabsProps): ReactElement {
    const Link = linkAs ?? PlainLink;
    const reducedMotion = useReducedMotion() ?? false;
    const groupId = useId();
    const underlineId = `nav-tabs-underline-${groupId}`;

    return (
        <LayoutGroup id={groupId}>
            <nav
                aria-label="Sections"
                className={cn('nice-scroll flex w-full items-center gap-1 overflow-x-auto', className)}
            >
                {items.map((item) => {
                    const active = isActive(item.href, activeHref);

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                                tabClassName,
                                active ? 'text-(--flesh)' : 'text-(--text-muted) hover:text-(--text)'
                            )}
                        >
                            {item.label}
                            {active ? (
                                <m.span
                                    layoutId={underlineId}
                                    aria-hidden
                                    transition={reducedMotion ? { duration: 0 } : layoutSpring}
                                    className={cn('absolute inset-x-0 bottom-0 h-0.5 bg-(--flesh)')}
                                />
                            ) : null}
                        </Link>
                    );
                })}
            </nav>
        </LayoutGroup>
    );
}

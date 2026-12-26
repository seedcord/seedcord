import { BRAND_COLORS } from '@seedcord/brand';

import { MaterwelonGlyph } from '#src/brand/MaterwelonGlyph';

import { GLYPH_SIZE, OG_SIZE } from './og';
import { SUB_TEXT } from './palette';

import type { CSSProperties, ReactElement, ReactNode } from 'react';

const INSET = 48;
const RADIUS = 4;
const DROP = 10;

const BORDER = `3px solid ${BRAND_COLORS.seedDark}`;

const panelBase: CSSProperties = {
    position: 'absolute',
    left: INSET,
    top: INSET,
    width: OG_SIZE.width - INSET * 2,
    height: OG_SIZE.height - INSET * 2,
    borderRadius: RADIUS
};

// takumi's drop-shadow offset doesn't follow a parent scale()
export function OgMark({ width, offset }: { width: number; offset: number }): ReactElement {
    const ink = BRAND_COLORS.seedDark;
    const height = (width * GLYPH_SIZE.height) / GLYPH_SIZE.width;

    return (
        <div style={{ position: 'relative', display: 'flex', flexShrink: 0, width, height }}>
            <div
                style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    display: 'flex',
                    opacity: 0.85,
                    transform: `translate(${offset}px, ${offset}px)`
                }}
            >
                <MaterwelonGlyph width={width} fills={{ flesh: ink, seeds: ink, rind: ink, pith: ink }} />
            </div>
            {/* position: relative keeps the colors above the absolute shadow because CSS paints positioned boxes after in-flow ones */}
            <div style={{ position: 'relative', display: 'flex' }}>
                <MaterwelonGlyph
                    width={width}
                    fills={{
                        flesh: BRAND_COLORS.flesh,
                        seeds: BRAND_COLORS.seedDark,
                        rind: BRAND_COLORS.rind,
                        pith: BRAND_COLORS.pith
                    }}
                />
            </div>
        </div>
    );
}

const badgeBase: CSSProperties = {
    display: 'flex',
    fontFamily: 'JetBrains Mono',
    fontSize: 22,
    letterSpacing: 1,
    textTransform: 'uppercase',
    borderRadius: 6
};

function Pill({ label, accent }: { label: string; accent: string }): ReactElement {
    return (
        <div style={{ ...badgeBase, color: BRAND_COLORS.pith, backgroundColor: accent, padding: '6px 15px' }}>
            {label}
        </div>
    );
}

function Badge({ label }: { label: string }): ReactElement {
    return (
        <div style={{ ...badgeBase, color: SUB_TEXT, border: '2px solid rgba(45,51,40,0.28)', padding: '5px 14px' }}>
            {label}
        </div>
    );
}

function PageFooter({ domain }: { domain: string }): ReactElement {
    return (
        <OgFooter height={84} paddingX={46}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <OgMark width={40} offset={2} />
                <div
                    style={{
                        display: 'flex',
                        fontFamily: 'Space Grotesk',
                        fontWeight: 600,
                        fontSize: 31,
                        letterSpacing: -1.2,
                        color: BRAND_COLORS.seedDark
                    }}
                >
                    seedcord
                </div>
            </div>
            <div style={{ display: 'flex', fontFamily: 'JetBrains Mono', fontSize: 20, color: BRAND_COLORS.seedDark }}>
                {domain}
            </div>
        </OgFooter>
    );
}

interface NameStep {
    fontSize: number;
    descLines: number;
}

// the description shows one row fewer once the name wraps to a second line
const NAME_STEPS = [
    { upTo: 18, fontSize: 72, descLines: 5 },
    { upTo: 24, fontSize: 60, descLines: 5 }
];
const LONGEST_NAME: NameStep = { fontSize: 50, descLines: 4 };

function nameStep(name: string): NameStep {
    return NAME_STEPS.find((step) => name.length <= step.upTo) ?? LONGEST_NAME;
}

function PageBody({ pill, accent, meta, name, description }: OgPageCardProps): ReactElement {
    const { fontSize, descLines } = nameStep(name);
    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                padding: '38px 48px',
                gap: 24,
                justifyContent: 'center'
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Pill label={pill} accent={accent} />
                {meta.map((m) => (
                    <Badge key={m} label={m} />
                ))}
            </div>
            <div
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    fontFamily: 'Space Grotesk',
                    fontWeight: 600,
                    fontSize,
                    letterSpacing: -2,
                    lineHeight: 1.02,
                    color: accent
                }}
            >
                {name}
            </div>
            <div
                style={{
                    display: 'block',
                    maxWidth: 980,
                    fontFamily: 'Hanken Grotesk',
                    fontSize: 32,
                    lineHeight: 1.4,
                    color: SUB_TEXT,
                    lineClamp: descLines
                }}
            >
                {description}
            </div>
        </div>
    );
}

export interface OgPageCardProps {
    pill: string;
    accent: string;
    meta: readonly string[];
    name: string;
    description: string;
    domain: string;
}

export function OgPageCard(props: OgPageCardProps): ReactElement {
    return (
        <OgFrame>
            <PageBody {...props} />
            <PageFooter domain={props.domain} />
        </OgFrame>
    );
}

/** Reads back what the card draws, for the `alt` on a page's `og:image`. */
export function ogPageCardAlt({ pill, name, meta }: Pick<OgPageCardProps, 'pill' | 'name' | 'meta'>): string {
    const badges = meta.length > 0 ? `, ${meta.join(', ')}` : '';
    return `A seedcord card reading ${name}, labelled ${pill}${badges}`;
}

export function OgFooter({
    height,
    paddingX,
    children
}: {
    height: number;
    paddingX: number;
    children: ReactNode;
}): ReactElement {
    return (
        <div
            style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                height,
                padding: `0 ${paddingX}px`,
                borderTop: BORDER
            }}
        >
            {children}
        </div>
    );
}

// every seedcord og card draws this frame around a body and footer from the app
export function OgFrame({ children }: { children: ReactNode }): ReactElement {
    return (
        <div
            style={{
                position: 'relative',
                display: 'flex',
                width: OG_SIZE.width,
                height: OG_SIZE.height,
                backgroundColor: BRAND_COLORS.pith
            }}
        >
            <div
                style={{
                    ...panelBase,
                    backgroundColor: BRAND_COLORS.seedDark,
                    transform: `translate(${DROP}px, ${DROP}px)`
                }}
            />
            <div
                style={{
                    ...panelBase,
                    display: 'flex',
                    flexDirection: 'column',
                    backgroundColor: BRAND_COLORS.pith,
                    border: BORDER
                }}
            >
                {children}
            </div>
        </div>
    );
}

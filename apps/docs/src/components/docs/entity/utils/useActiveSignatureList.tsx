'use client';

import { useState, useEffect } from 'react';

export interface ActiveSignatureListProps {
    id: string;
    anchor?: string;
}

export function useActiveSignatureList(
    signatures: readonly ActiveSignatureListProps[]
): readonly [string, (id: string) => void] {
    const [activeId, setActiveId] = useState<string>(() => signatures[0]?.id ?? '');

    const effectiveActiveId = signatures.some((s) => s.id === activeId) ? activeId : (signatures[0]?.id ?? '');

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;

        const handleHash = (): void => {
            const hash = globalThis.location.hash.slice(1);
            if (!hash) return;
            const matching = signatures.find((s) => s.id === hash || s.anchor === hash);
            if (matching) {
                setActiveId(matching.id);
            }
        };

        // justified: window.location.hash is unavailable during SSR; the timer schedules a post-hydration read so the URL hash sets the initial active signature.
        const initTimeout = globalThis.setTimeout(handleHash, 0);
        globalThis.addEventListener('hashchange', handleHash);
        return () => {
            globalThis.clearTimeout(initTimeout);
            globalThis.removeEventListener('hashchange', handleHash);
        };
    }, [signatures]);

    const setActive = (id: string): void => {
        if (id === activeId) return;
        setActiveId(id);
        if (typeof window !== 'undefined') {
            try {
                globalThis.location.hash = id;
            } catch {
                // ignore
            }
        }
    };

    return [effectiveActiveId, setActive] as const;
}

'use client';

import { useCallback, useEffect } from 'react';

export function useMemberNavigation(): (anchorId: string) => void {
    const openMemberSection = useCallback((anchorId: string) => {
        if (!anchorId || typeof document === 'undefined') {
            return;
        }

        const targetElement = document.getElementById(anchorId);

        if (targetElement) {
            globalThis.requestAnimationFrame(() => {
                targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        }
    }, []);

    useEffect(() => {
        const handleHashNavigation = (): void => {
            if (typeof window === 'undefined') {
                return;
            }

            const targetId = globalThis.location.hash.replace(/^#/, '');
            if (targetId) {
                openMemberSection(targetId);
            }
        };

        handleHashNavigation();
        globalThis.addEventListener('hashchange', handleHashNavigation);

        return () => {
            globalThis.removeEventListener('hashchange', handleHashNavigation);
        };
    }, [openMemberSection]);

    return openMemberSection;
}

import { useInView } from 'motion/react';
import { useSyncExternalStore } from 'react';

import type { RefObject } from 'react';

function subscribeToFocus(onChange: () => void): () => void {
    window.addEventListener('focus', onChange);
    window.addEventListener('blur', onChange);
    return () => {
        window.removeEventListener('focus', onChange);
        window.removeEventListener('blur', onChange);
    };
}

// pause endless animations when this is false. a running one makes the browser draw a new frame
// on every display refresh, even when nobody can see it
export function useWatched(ref: RefObject<Element | null>): boolean {
    const inView = useInView(ref);
    const focused = useSyncExternalStore(
        subscribeToFocus,
        () => document.hasFocus(),
        () => false
    );
    return inView && focused;
}

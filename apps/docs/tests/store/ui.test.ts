import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

// justified: jsdom under vitest 4 exposes window.localStorage without Storage methods; the store needs a real Storage shim installed before import.
function installStorageShim(): void {
    const data = new Map<string, string>();
    const shim: Storage = {
        get length() {
            return data.size;
        },
        clear: () => data.clear(),
        getItem: (key: string) => (data.has(key) ? (data.get(key) ?? null) : null),
        key: (index: number) => [...data.keys()][index] ?? null,
        removeItem: (key: string) => {
            data.delete(key);
        },
        setItem: (key: string, value: string) => {
            data.set(key, String(value));
        }
    };
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: shim
    });
}

installStorageShim();

const { useUIStore } = await import('#store/ui');

const initialState = useUIStore.getState();

function resetStore(): void {
    useUIStore.setState(
        {
            isMobileNavOpen: initialState.isMobileNavOpen,
            memberAccessLevel: initialState.memberAccessLevel
        },
        false
    );
}

beforeEach(() => {
    globalThis.localStorage.clear();
    resetStore();
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('useUIStore', () => {
    describe('member access level', () => {
        it('persists memberAccessLevel under docs.memberAccessLevel', () => {
            const setItem = vi.spyOn(globalThis.localStorage, 'setItem');

            useUIStore.getState().setMemberAccessLevel('public');

            expect(setItem).toHaveBeenCalledWith('docs.memberAccessLevel', 'public');
            expect(globalThis.localStorage.getItem('docs.memberAccessLevel')).toBe('public');
        });

        it('preserves unrelated fields when memberAccessLevel changes', () => {
            useUIStore.setState({ isMobileNavOpen: true });

            useUIStore.getState().setMemberAccessLevel('public');

            const snapshot = useUIStore.getState();
            expect(snapshot.memberAccessLevel).toBe('public');
            expect(snapshot.isMobileNavOpen).toBe(true);
        });
    });

    describe('hydration', () => {
        it('does not read from localStorage on getState; prior entries do not override defaults', async () => {
            globalThis.localStorage.setItem('docs.memberAccessLevel', 'public');

            const getItem = vi.spyOn(globalThis.localStorage, 'getItem');

            vi.resetModules();
            const { useUIStore: freshStore } = await import('#store/ui');

            expect(freshStore.getState().memberAccessLevel).toBe('protected');
            expect(getItem).not.toHaveBeenCalled();
        });
    });
});

import { describe, expect, it } from 'vite-plus/test';

import { noticesOf } from '#ui/notices';
import { DevStore } from '#ui/stores/DevStore';

import type { DevState } from '#ui/stores/DevStore';

function running(): DevStore {
    const store = new DevStore();
    store.setPhase('running');
    store.setBusy(false);
    return store;
}

const keysOf = (state: DevState): string[] => noticesOf(state).map((notice) => notice.key);

describe('noticesOf', () => {
    it('is empty while the session is clean', () => {
        expect(noticesOf(running().getState())).toHaveLength(0);
    });

    it.each([
        ['quit', 'press Ctrl-C again'],
        ['disconnect', 'press Ctrl-D again']
    ] as const)('ranks a pending %s confirm first and gives it a card', (confirm, action) => {
        const store = running();
        store.setError(new Error('boom'));
        store.setPendingConfirm(confirm);

        const [top] = noticesOf(store.getState());

        expect(top?.key).toBe(`confirm:${confirm}`);
        expect(top?.action).toBe(action);
        expect(top?.card).toBeDefined();
    });

    it('reports an opening tunnel and clears once it is live', () => {
        const store = running();
        store.setTunnel('opening');

        expect(keysOf(store.getState())).toContain('tunnel');

        store.setTunnel('live');
        expect(keysOf(store.getState())).not.toContain('tunnel');
    });

    it('words the command prompt with its count and its keys', () => {
        const store = running();
        store.apply({ type: 'command-update-prompt', files: ['a.ts', 'b.ts', 'c.ts', 'd.ts'] });

        expect(noticesOf(store.getState())[0]?.summary).toBe('4 commands updated');
    });

    it('singularises a one-file prompt', () => {
        const store = running();
        store.apply({ type: 'command-update-prompt', files: ['a.ts'] });

        expect(noticesOf(store.getState())[0]?.summary).toBe('1 command updated');
    });

    it('ranks the prompt above an error', () => {
        const store = running();
        store.setError(new Error('boom'));
        store.apply({ type: 'command-update-prompt', files: ['a.ts'] });

        expect(keysOf(store.getState())).toStrictEqual(['commands', 'error']);
    });

    // filtering on the phase removes the card entirely because the runner sets the phase and the notice together
    it('keeps the error notice while the phase reads error', () => {
        const store = running();
        store.setPhase('error');
        store.setError(new Error('boom'));

        expect(keysOf(store.getState())).toStrictEqual(['error']);
    });

    it('shows the restart notice once a restart is needed', () => {
        const store = running();
        store.apply({ type: 'change-needs', needs: 'restart' });

        expect(keysOf(store.getState())).toStrictEqual(['change:restart']);
    });

    it('shows the key each notice answers to', () => {
        const store = running();
        store.setError(new Error('boom'));
        store.apply({ type: 'change-needs', needs: 'restart' });
        store.apply({ type: 'command-update-prompt', files: ['a.ts'] });

        expect(noticesOf(store.getState()).map((notice) => notice.action)).toStrictEqual([
            'refresh? y/n',
            'press r to restart',
            'press r to restart'
        ]);
    });

    it('offers the quit as the way past an error while a quit is pending', () => {
        const store = running();
        store.apply({ type: 'change-needs', needs: 'quit' });
        store.setError(new Error('boom'));

        expect(noticesOf(store.getState()).map((notice) => notice.action)).toStrictEqual([
            'press q to quit, then run seedcord dev again',
            'press q to quit, then run seedcord dev again'
        ]);
    });

    it('gives the quit confirmation and the quit card different keys', () => {
        const store = running();
        store.apply({ type: 'change-needs', needs: 'quit' });
        store.setPendingConfirm('quit');

        const keys = keysOf(store.getState());

        expect(new Set(keys).size).toBe(keys.length);
    });

    it('summarises an error with its message alone', () => {
        const store = running();
        store.setError(new Error('connect ECONNREFUSED 127.0.0.1:27017'));

        expect(noticesOf(store.getState())[0]?.summary).toBe('connect ECONNREFUSED 127.0.0.1:27017');
    });

    it('gives the restart notice an empty summary', () => {
        const store = running();
        store.apply({ type: 'change-needs', needs: 'restart' });

        expect(noticesOf(store.getState())[0]?.summary).toBe('');
    });
});

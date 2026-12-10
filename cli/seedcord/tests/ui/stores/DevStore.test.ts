import { describe, it, expect, onTestFinished, vi } from 'vite-plus/test';

import { DevStore } from '#ui/stores/DevStore';

import type { DevEvent } from '#commands/dev/runtime/events';

function endpointsAt(port: number): DevEvent {
    return { type: 'discord-endpoints', endpoints: { port, interactions: true, webhookTypes: [] } };
}

describe('DevStore', () => {
    it('starts in the initial state', () => {
        const state = new DevStore().getState();
        expect(state).toMatchObject({
            phase: 'starting',
            isBusy: true,
            error: null,
            changeNeeds: null,
            commandUpdatePrompt: null
        });
    });

    it('clears a pending confirm once the phase changes under it', () => {
        const store = new DevStore();
        store.setPhase('running');
        store.setPendingConfirm('disconnect');

        store.setPhase('disconnected');

        expect(store.getState().pendingConfirm).toBeNull();
    });

    it('scalar setters patch their field and emit one change each', () => {
        const store = new DevStore();
        const onChange = vi.fn();
        store.on('change', onChange);

        store.setStatus('running');
        store.setBusy(false);
        store.setPhase('running');
        store.setError(new Error('boom'));
        store.setTransport({ name: '@seedcord/gateway', version: '1.2.3', target: 'server' });
        store.setTunnel('live');

        const state = store.getState();
        expect(state.status).toBe('running');
        expect(state.isBusy).toBe(false);
        expect(state.phase).toBe('running');
        expect(state.error).toBeInstanceOf(Error);
        expect(state.transport).toEqual({ name: '@seedcord/gateway', version: '1.2.3', target: 'server' });
        expect(state.tunnel).toBe('live');
        expect(onChange).toHaveBeenCalledTimes(6);
    });

    it('getState returns a stable reference until the next mutation', () => {
        const store = new DevStore();
        const first = store.getState();
        expect(store.getState()).toBe(first);

        store.setBusy(false);
        expect(store.getState()).not.toBe(first);
    });

    it('beginRestart applies an atomic reconnecting patch in a single change', () => {
        const store = new DevStore();
        store.setError(new Error('boom'));
        const onChange = vi.fn();
        store.on('change', onChange);

        store.beginRestart();

        expect(store.getState()).toMatchObject({
            phase: 'starting',
            isBusy: true,
            changeNeeds: null,
            error: null,
            status: 'Restarting…'
        });
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('beginDisconnect applies an atomic disconnect patch in a single change', () => {
        const store = new DevStore();
        const onChange = vi.fn();
        store.on('change', onChange);

        store.beginDisconnect();

        expect(store.getState()).toMatchObject({
            phase: 'disconnected',
            isBusy: true,
            changeNeeds: null,
            error: null,
            status: 'Disconnecting…'
        });
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('beginQuit applies an atomic quitting patch in a single change', () => {
        const store = new DevStore();
        const onChange = vi.fn();
        store.on('change', onChange);

        store.beginQuit();

        expect(store.getState()).toMatchObject({ phase: 'quitting', isBusy: true, status: 'Shutting down…' });
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('sets changeNeeds to restart without changing the phase', () => {
        const store = new DevStore();
        store.setPhase('running');
        store.apply({ type: 'change-needs', needs: 'restart' });

        expect(store.getState()).toMatchObject({ phase: 'running', changeNeeds: 'restart' });
    });

    it('keeps a needed quit through a later restart event and a restart', () => {
        const store = new DevStore();
        store.apply({ type: 'change-needs', needs: 'quit' });
        store.apply({ type: 'change-needs', needs: 'restart' });
        store.beginRestart();

        expect(store.getState().changeNeeds).toBe('quit');
    });

    it('apply reduces command-update-prompt into the prompt files', () => {
        const store = new DevStore();
        const files = ['a.ts', 'b.ts'];
        store.apply({ type: 'command-update-prompt', files });

        expect(store.getState().commandUpdatePrompt).toEqual(files);
    });

    it.each(['beginRestart', 'beginDisconnect'] as const)('%s clears the port of the run that ended', (method) => {
        const store = new DevStore();
        store.apply(endpointsAt(4321));

        store[method]();

        expect(store.getState().port).toBeNull();
    });

    it('takes the bound port from a discord-endpoints event', () => {
        const store = new DevStore();
        store.apply(endpointsAt(4000));

        expect(store.getState().port).toBe(4000);
    });

    it('apply shows a progress step in the status line', () => {
        const store = new DevStore();
        store.apply({ type: 'progress', status: 'Starting workerd…' });

        expect(store.getState().status).toBe('Starting workerd…');
    });

    it('clearPrompt removes the pending prompt with one change', () => {
        const store = new DevStore();
        store.apply({ type: 'command-update-prompt', files: ['a.ts'] });
        const onChange = vi.fn();
        store.on('change', onChange);

        store.clearPrompt();

        expect(store.getState().commandUpdatePrompt).toBeNull();
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('keeps counting while a restart is pending and starts over once the bot restarts', () => {
        vi.useFakeTimers({ toFake: ['Date'], now: 1000 });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        const store = new DevStore();

        store.setPhase('running');
        vi.setSystemTime(2000);
        store.apply({ type: 'change-needs', needs: 'restart' });
        expect(store.getState().liveSinceMs).toBe(1000);

        store.beginRestart();
        expect(store.getState().liveSinceMs).toBeNull();
        store.setPhase('running');
        expect(store.getState().liveSinceMs).toBe(2000);
    });

    it('apply throws on an unknown event type (exhaustiveness guard)', () => {
        const store = new DevStore();
        // exhaustiveness is compile-checked via assertNever; this proves the runtime guard too.
        expect(() => store.apply({ type: 'nope' } as unknown as DevEvent)).toThrow();
    });
});

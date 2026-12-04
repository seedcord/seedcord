import { MotionProvider } from '@seedcord/ui';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vite-plus/test';

import { TocBar } from '#components/TocBar';

import type { TOCItemType } from 'fumadocs-core/toc';

const ITEMS: readonly TOCItemType[] = [
    { title: 'Do this', url: '#do-this', depth: 2 },
    { title: 'How it works', url: '#how-it-works', depth: 2 },
    { title: 'Related', url: '#related', depth: 2 }
];

const TRIGGER = /On this page/;

function renderBar(): void {
    render(
        <MotionProvider>
            <TocBar items={ITEMS} activeIds={new Set(['do-this'])} currentId="do-this" pageTitle="The dev loop" />
            <a href="#elsewhere">elsewhere</a>
        </MotionProvider>
    );
}

function trigger(): HTMLElement {
    return screen.getByRole('button', { name: TRIGGER });
}

function click(element: HTMLElement): void {
    act(() => {
        fireEvent.click(element);
    });
}

function pressEscape(): void {
    act(() => {
        fireEvent.keyDown(globalThis.window, { key: 'Escape' });
    });
}

describe('TocBar', () => {
    it('shows the heading you are in', () => {
        renderBar();

        expect(trigger()).toHaveTextContent('Do this');
    });

    it('keeps its accessible name without reading the label it hides', () => {
        renderBar();

        expect(screen.getByRole('button', { name: /On this page:\s*Do this/ })).toBeInTheDocument();
    });

    it('opens the panel and closes it again', async () => {
        renderBar();

        click(trigger());
        expect(screen.getByRole('link', { name: 'How it works' })).toBeInTheDocument();

        click(trigger());
        await waitFor(() => {
            expect(screen.queryByRole('link', { name: 'How it works' })).toBeNull();
        });
    });

    it('closes when a row is picked', async () => {
        renderBar();

        click(trigger());
        click(screen.getByRole('link', { name: 'Related' }));

        await waitFor(() => {
            expect(screen.queryByRole('link', { name: 'Related' })).toBeNull();
        });
    });

    it('points aria-controls at the panel it opens', () => {
        renderBar();

        click(trigger());
        const controls = trigger().getAttribute('aria-controls');

        expect(controls).toBeTruthy();
        expect(document.getElementById(controls ?? '')).toBeInTheDocument();
    });

    it('returns focus to the trigger when escape closes it', () => {
        renderBar();

        click(trigger());
        screen.getByRole('link', { name: 'How it works' }).focus();
        pressEscape();

        expect(trigger()).toHaveFocus();
    });

    it("doesn't move focus when escape arrives from outside the bar", () => {
        renderBar();
        const outside = screen.getByRole('link', { name: 'elsewhere' });

        click(trigger());
        outside.focus();
        pressEscape();

        expect(outside).toHaveFocus();
    });
});

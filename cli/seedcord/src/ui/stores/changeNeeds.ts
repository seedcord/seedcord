import { upperFirst } from 'es-toolkit';

export type ChangeNeeds = 'restart' | 'quit';

export const CHANGE_NEEDS = {
    restart: { title: 'Restart required', reason: 'A change needs a full restart.', key: 'r', after: 'to restart' },
    quit: {
        title: 'Quit required',
        reason: "A restart can't apply this change.",
        key: 'q',
        after: 'to quit, then run seedcord dev again'
    }
} as const satisfies Record<ChangeNeeds, { title: string; reason: string; key: string; after: string }>;

export function pressFor(needs: ChangeNeeds): string {
    const { key, after } = CHANGE_NEEDS[needs];
    return `press ${key} ${after}`;
}

export function pressLine(needs: ChangeNeeds): string {
    return `${upperFirst(pressFor(needs))}.`;
}

export function statusFor(needs: ChangeNeeds): string {
    return `${CHANGE_NEEDS[needs].title}. ${pressLine(needs)}`;
}

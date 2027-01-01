import { upperFirst } from 'es-toolkit/string/upperFirst';

export const CHANGE_NEEDS = {
    restart: { title: 'Restart required', reason: 'A change needs a full restart.', key: 'r', after: 'to restart' },
    quit: {
        title: 'Quit required',
        reason: "A restart can't apply this change.",
        key: 'q',
        after: 'to quit, then run seedcord dev again'
    }
} as const satisfies Record<string, { title: string; reason: string; key: string; after: string }>;

export type ChangeNeeds = keyof typeof CHANGE_NEEDS;

export function recoveryFor(changeNeeds: ChangeNeeds | null): ChangeNeeds {
    return changeNeeds ?? 'restart';
}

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

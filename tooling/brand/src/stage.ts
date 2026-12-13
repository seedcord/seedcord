export const STAGE = 'rc';

export function stageNotice(affected: string): string {
    return `seedcord finally has a release candidate! The framework is very stable now, though you may need to change ${affected} if we find things that need small breaking fixes. The changelog will have everything you need to safely update ${affected}.`;
}

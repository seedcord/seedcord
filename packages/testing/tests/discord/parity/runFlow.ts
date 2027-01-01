import { Summary } from './summary';

import type { Server } from './api';

type AnsweredId = string;
export type Step = (method: string, path: string, body?: object, file?: File) => Promise<AnsweredId>;

export async function runFlow(
    server: Server,
    existingIds: readonly string[],
    run: (step: Step) => Promise<unknown>
): Promise<Record<string, object>[]> {
    const summary = new Summary();
    summary.clean(existingIds);
    const answers: Record<string, object>[] = [];
    await run(async (method, path, body, file) => {
        const answer = await server.call(method, path, body, file);
        answers.push({ [`${method} ${String(summary.clean(path))}`]: summary.answer(answer) });
        const [first] = [answer.body].flat();
        const hasId = answer.status < 300 && typeof first === 'object' && first !== null && 'id' in first;
        return hasId ? String(first.id) : '';
    });
    return answers;
}

import { PRODUCTION_ORIGIN } from '@seedcord/brand';
import { embedding, guideResult, loadOnce, parseQuestion, QUESTION_RULE, SectionIndex } from '@seedcord/docs-search';
import { TWIN } from '@seedcord/ui/PageAsset';
import { GUIDE } from '@seedcord/ui/sites';

import { ERROR_CODES } from '#lib/errorCodes';
import { TwinSections } from '#lib/TwinSections';

import type { GuideAnswer, GuideHit, GuideService, Question } from '@seedcord/docs-search';
import type { Assets } from '@seedcord/ui/fetchAsset';
import type { ExtractStrict } from 'type-fest';

export interface AnswerEnv {
    ASSETS: Assets;
    AI: { run(model: typeof embedding.model, input: ReturnType<typeof embedding.request>): Promise<unknown> };
}

type Ranked = { hits: ReturnType<SectionIndex['rank']> } | ExtractStrict<GuideAnswer, { retryAfterSeconds: number }>;

const RESULTS = 8;
// 4 of the guide's 730 sections ran past this when it was set, the longest at about 11,000
const SECTION_CAP = 6_000;
const SECOND_MS = 1000;
const DAY_MS = 86_400_000;

// workers ai puts its error code first in the message. 4006 is the daily free allowance running out
const isOutForTheDay = (error: unknown): boolean => error instanceof Error && error.message.startsWith('4006:');

// the free allowance resets at 00:00 UTC
const secondsUntilReset = (now: number): number => Math.ceil((DAY_MS - (now % DAY_MS)) / SECOND_MS);

// the assets binding reads only the path
const readAsset = (env: AnswerEnv, path: string): Promise<Response> =>
    env.ASSETS.fetch(new Request(new URL(GUIDE.path + path, PRODUCTION_ORIGIN)));

const indexFor = loadOnce((env: AnswerEnv) => SectionIndex.load((path) => readAsset(env, path)));

function anchorOf(path: string): { page: string; id: string | undefined } {
    const hash = path.indexOf('#');
    return hash === -1 ? { page: path, id: undefined } : { page: path.slice(0, hash), id: path.slice(hash + 1) };
}

export class GuideAnswers implements GuideService {
    constructor(private readonly env: AnswerEnv) {}

    index(): Promise<SectionIndex> {
        return indexFor(this.env);
    }

    async rank(asked: Question, index: SectionIndex): Promise<Ranked> {
        const { question } = ERROR_CODES.read(asked);
        let result: unknown;
        try {
            result = await this.env.AI.run(embedding.model, embedding.request([embedding.query(question)]));
        } catch (error) {
            if (!isOutForTheDay(error)) throw error;
            return { retryAfterSeconds: secondsUntilReset(Date.now()) };
        }
        // one query in, one vector out
        const vector = embedding.vectors(result, 1).flat();
        return { hits: index.rank(vector, RESULTS) };
    }

    // the answer skips a hit inside another hit's section because that section already prints its text
    async withSections(hits: readonly GuideHit[]): Promise<GuideHit[]> {
        const pages = Map.groupBy(hits, (hit) => anchorOf(hit.path).page);
        const twins = new Map(
            await Promise.all(
                [...pages].map(async ([page, onPage]) => {
                    const twin = await this.twin(page);
                    const nested = twin?.nested(onPage.flatMap((hit) => anchorOf(hit.path).id ?? []));
                    return [page, { twin, nested }] as const;
                })
            )
        );

        return hits.flatMap((hit) => {
            const { page, id } = anchorOf(hit.path);
            // every hit's page is a key, and twin is undefined only when the page's twin is missing
            const { twin, nested } = twins.get(page) ?? {};
            if (twin === undefined) return [hit];
            if (id !== undefined && nested?.has(id) === true) return [];
            const section = twin.section(id);
            return [section === undefined ? hit : { ...hit, section }];
        });
    }

    private async twin(page: string): Promise<TwinSections | undefined> {
        const response = await readAsset(this.env, TWIN.exportPath(page));
        return response.ok ? new TwinSections(await response.text(), { cap: SECTION_CAP }) : undefined;
    }

    // the calling worker limits its own users
    async ask(input: string): Promise<GuideAnswer> {
        const question = parseQuestion(input);
        if (question === undefined) throw new Error(`A question has to be ${QUESTION_RULE}.`);

        const ranked = await this.rank(question, await this.index());
        if ('retryAfterSeconds' in ranked) return ranked;
        return { hits: ranked.hits.map((hit) => guideResult(hit, { by: 'meaning' }, GUIDE)) };
    }
}

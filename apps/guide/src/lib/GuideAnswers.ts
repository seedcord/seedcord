import { PRODUCTION_ORIGIN } from '@seedcord/brand';
import {
    embedding,
    guideResult,
    loadOnce,
    parseQuestion,
    QUESTION_RULE,
    readJson,
    SectionIndex
} from '@seedcord/docs-search';
import { GUIDE } from '@seedcord/ui/site/sites';

import { ERROR_CODES } from '#lib/errorCodes';
import { PAGE_SECTIONS } from '#lib/pageSections';
import { SectionedHits } from '#lib/SectionedHits';

import type { PageSections } from '#lib/pageSections';

import type { GuideAnswer, GuideHit, GuideService, Question, SectionedHit } from '@seedcord/docs-search';
import type { Assets } from '@seedcord/ui/site/fetchAsset';
import type { ExtractStrict } from 'type-fest';

export interface AnswerEnv {
    ASSETS: Assets;
    AI: { run(model: typeof embedding.model, input: ReturnType<typeof embedding.request>): Promise<unknown> };
}

type Ranked = { hits: ReturnType<SectionIndex['rank']> } | ExtractStrict<GuideAnswer, { retryAfterSeconds: number }>;

const RESULTS = 8;
const SECOND_MS = 1000;
const DAY_MS = 24 * 60 * 60 * SECOND_MS;

// workers ai puts its error code first in the message. 4006 is the daily free allowance running out
const isOutForTheDay = (error: unknown): boolean => Error.isError(error) && error.message.startsWith('4006:');

// the free allowance resets at 00:00 UTC
const secondsUntilReset = (now: number): number => Math.ceil((DAY_MS - (now % DAY_MS)) / SECOND_MS);

// the assets binding reads only the path
const fetchGuideAsset = (env: AnswerEnv, path: string): Promise<Response> =>
    env.ASSETS.fetch(new Request(new URL(GUIDE.path + path, PRODUCTION_ORIGIN)));

const indexFor = loadOnce((env: AnswerEnv) => SectionIndex.load((path) => fetchGuideAsset(env, path)));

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

    async withSections(hits: readonly GuideHit[]): Promise<SectionedHit[]> {
        const sectioned = await SectionedHits.load(hits, (page) =>
            readJson<PageSections>(PAGE_SECTIONS.exportPath(page), (path) => fetchGuideAsset(this.env, path))
        );
        return sectioned.answer();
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

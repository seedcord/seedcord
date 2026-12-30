import { describe, expect, it } from 'vite-plus/test';

import { ReleaseEntries } from '#src/release/ReleaseEntries';

const lines = (...rows: string[]): string => `${rows.join('\n')}\n`;

const CORE = lines(
    '# @seedcord/core',
    '',
    '## 0.7.0',
    '',
    '### 💥 Breaking',
    '',
    '- Renamed `routeId` to `origin`. ([#311](url))',
    '',
    '### ✨ Minor',
    '',
    '- Added `dispatchId` to every bus key. ([#311](url))',
    '- `interactionDispatched` now carries `userId`. ([#310](url))',
    '',
    '### 🩹 Patch',
    '',
    '#### 📦 Seedcord packages',
    '',
    '- `@seedcord/types` 0.12.0 → 0.13.0',
    ''
);

const GATEWAY = lines(
    '# @seedcord/gateway',
    '',
    '## 0.6.0',
    '',
    '### ✨ Minor',
    '',
    '- Added `dispatchId` to every bus key. ([#311](url))',
    ''
);

describe('ReleaseEntries', () => {
    it('groups a package entry under its bucket', () => {
        const entries = new ReleaseEntries([{ name: '@seedcord/core', version: '0.7.0', changelog: CORE }]);

        expect(entries.breaking).toEqual([
            { summary: 'Renamed `routeId` to `origin`. ([#311](url))', packages: ['@seedcord/core'] }
        ]);
        expect(entries.minor).toHaveLength(2);
    });

    it('lists every package sharing one summary', () => {
        const entries = new ReleaseEntries([
            { name: '@seedcord/core', version: '0.7.0', changelog: CORE },
            { name: '@seedcord/gateway', version: '0.6.0', changelog: GATEWAY }
        ]);

        expect(entries.minor[0]).toEqual({
            summary: 'Added `dispatchId` to every bus key. ([#311](url))',
            packages: ['@seedcord/core', '@seedcord/gateway']
        });
        expect(entries.minor).toHaveLength(2);
    });

    it('files a summary shared across headings once, under the highest one', () => {
        const http = lines(
            '# @seedcord/http',
            '',
            '## 0.8.1',
            '',
            '### 🩹 Patch',
            '',
            '- Added `dispatchId` to every bus key. ([#311](url))',
            ''
        );

        const entries = new ReleaseEntries([
            { name: '@seedcord/http', version: '0.8.1', changelog: http },
            { name: '@seedcord/gateway', version: '0.6.0', changelog: GATEWAY }
        ]);

        expect(entries.minor).toEqual([
            {
                summary: 'Added `dispatchId` to every bus key. ([#311](url))',
                packages: ['@seedcord/http', '@seedcord/gateway']
            }
        ]);
        expect(entries.patch).toEqual([]);
    });

    it('keeps a shared summary under the higher heading when the lower one arrives second', () => {
        const http = lines(
            '# @seedcord/http',
            '',
            '## 0.8.1',
            '',
            '### 🩹 Patch',
            '',
            '- Added `dispatchId` to every bus key. ([#311](url))',
            ''
        );

        const entries = new ReleaseEntries([
            { name: '@seedcord/gateway', version: '0.6.0', changelog: GATEWAY },
            { name: '@seedcord/http', version: '0.8.1', changelog: http }
        ]);

        expect(entries.minor).toEqual([
            {
                summary: 'Added `dispatchId` to every bus key. ([#311](url))',
                packages: ['@seedcord/gateway', '@seedcord/http']
            }
        ]);
        expect(entries.patch).toEqual([]);
    });

    it('leaves the seedcord package block out of the entries', () => {
        const entries = new ReleaseEntries([{ name: '@seedcord/core', version: '0.7.0', changelog: CORE }]);

        expect(entries.patch).toEqual([]);
    });

    it('skips an entry that a release candidate already posted, even when its link changed', () => {
        const posted = lines(
            '# @seedcord/core',
            '',
            '## 1.0.0-rc.0',
            '',
            '### 💥 Breaking',
            '',
            '- Renamed `routeId` to `origin`. ([#311](url), thanks [@someone](url))',
            '',
            '### ✨ Minor',
            '',
            '- Added `dispatchId` to every bus key. ([#311](url))',
            '',
            '## 0.7.0',
            '',
            '### 🩹 Patch',
            '',
            '- Updated the README. ([#300](url))',
            ''
        );
        const stable = lines(
            '# @seedcord/core',
            '',
            '## 1.0.0',
            '',
            '### 💥 Major (breaking)',
            '',
            '- Renamed `routeId` to `origin`. ([`e789223`](url))',
            '',
            '### ✨ Minor',
            '',
            '- Added `dispatchId` to every bus key. ([#311](url))',
            '- Added `dispatchId` to every bus key. It also has a type now. ([#320](url))',
            '',
            '### 🩹 Patch',
            '',
            '- Updated the README. ([#321](url))',
            ''
        );

        const entries = new ReleaseEntries([
            {
                name: '@seedcord/core',
                version: '1.0.0',
                changelog: stable,
                previous: { version: '1.0.0-rc.0', changelog: posted }
            }
        ]);

        expect(entries.breaking).toEqual([]);
        expect(entries.minor.map((entry) => entry.summary)).toEqual([
            'Added `dispatchId` to every bus key. It also has a type now. ([#320](url))'
        ]);
        // a new change can have the same wording as one from an older stable version
        expect(entries.patch.map((entry) => entry.summary)).toEqual(['Updated the README. ([#321](url))']);
    });

    it('returns empty lists for a version that the changelog lacks', () => {
        const entries = new ReleaseEntries([{ name: '@seedcord/core', version: '9.9.9', changelog: CORE }]);

        expect(entries.breaking).toEqual([]);
        expect(entries.minor).toEqual([]);
    });
});

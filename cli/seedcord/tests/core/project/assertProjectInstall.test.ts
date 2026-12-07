import { SeedcordErrorCode } from '@seedcord/errors';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { assertProjectInstall } from '#core/project/assertProjectInstall';
import { tempProject } from '#tests/tempProject';

describe('assertProjectInstall', () => {
    afterEach(() => {
        delete process.versions.pnp;
    });

    it("asks for seedcord as a dev dependency when the project doesn't install it", async () => {
        await using project = await tempProject({ 'package.json': '{}' });

        expect(() => assertProjectInstall(project.root, project.root)).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CliDependencyMissing })
        );
    });

    it("asks for the node-modules linker when yarn runs the cli under Plug'n'Play", async () => {
        process.versions.pnp = '3';
        await using project = await tempProject({ 'package.json': '{}' });

        expect(() => assertProjectInstall(project.root, project.root)).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CliYarnPnp })
        );
    });
});

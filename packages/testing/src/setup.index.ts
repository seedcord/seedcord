import { Envapter, merge, PortableSource } from 'envapt';
// eslint-disable-next-line import-x/no-unresolved -- the seedcord() plugin makes this module in the user's Vitest
import { load, logs, platformEnv, privilegedIntents, testEnv } from 'virtual:seedcord-testing/project';

import { setBotProject } from '#src/session/BotProject';
import { takeOverNetwork } from '#src/session/network';
import { TEST_ENV } from '#src/session/testApplication';
import { TestClock } from '#src/session/TestClock';

TestClock.shared.install();

// keep TEST_ENV last because merge() reads a key from the last source that has it
Envapter.useSource(merge(new PortableSource(platformEnv), new PortableSource(testEnv), new PortableSource(TEST_ENV)));

takeOverNetwork();
setBotProject({ load, logs, privilegedIntents });

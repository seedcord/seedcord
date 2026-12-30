import { syncBuiltinESMExports } from 'node:module';

import { takeOverBunNetwork } from '#src/session/bunNetwork';
import { takeOverNodeNetwork } from '#src/session/nodeNetwork';

if (process.versions.bun === undefined) takeOverNodeNetwork();
else takeOverBunNetwork();

// these files replaced functions in node:timers and node:https. a named import only gets the new ones after this
syncBuiltinESMExports();

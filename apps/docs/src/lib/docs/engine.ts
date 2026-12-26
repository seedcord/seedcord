import { VersionedDocsEngine } from '@seedcord/docs-engine';
import { fetchFileOrUrl, workspaceIndexLoader } from '@seedcord/docs-engine/workspace';
import { cache } from 'react';

export const newDocsEngine = (): VersionedDocsEngine => new VersionedDocsEngine(workspaceIndexLoader(), fetchFileOrUrl);

export const getDocsEngine = cache((): Promise<VersionedDocsEngine> => Promise.resolve(newDocsEngine()));

const REGISTRY = 'https://registry.npmjs.org';

interface Packument {
    'dist-tags'?: Record<string, string>;
    versions?: Record<string, { deprecated?: string }>;
}

interface RegistryEntry {
    deprecated: ReadonlySet<string>;
    latestTag: string | undefined;
}

async function entryOf(fullName: string): Promise<RegistryEntry> {
    const response = await fetch(`${REGISTRY}/${fullName.replace('/', '%2f')}`);
    if (!response.ok) throw new Error(`${fullName}: registry answered ${String(response.status)}`);

    const packument = (await response.json()) as Packument;
    return {
        // npm sets `deprecated` to the message string on every deprecated version
        deprecated: new Set(
            Object.entries(packument.versions ?? {})
                .filter(([, meta]) => typeof meta.deprecated === 'string')
                .map(([version]) => version)
        ),
        latestTag: packument['dist-tags']?.latest
    };
}

export class NpmRegistry {
    constructor(private readonly entries: ReadonlyMap<string, RegistryEntry>) {}

    static async read(fullNames: Iterable<string>, warn: (message: string) => void): Promise<NpmRegistry> {
        const entries = new Map<string, RegistryEntry>();
        await Promise.all(
            [...fullNames].map(async (fullName) => {
                try {
                    entries.set(fullName, await entryOf(fullName));
                } catch (error) {
                    // an unreachable registry keeps every version and leaves /latest/ on the newest stable
                    warn(`could not read ${fullName} from the npm registry: ${String(error)}`);
                }
            })
        );
        return new NpmRegistry(entries);
    }

    latestTag(fullName: string): string | undefined {
        return this.entries.get(fullName)?.latestTag;
    }

    withoutDeprecated(fullName: string, versions: Iterable<string>): string[] {
        const deprecated = this.entries.get(fullName)?.deprecated;
        return [...versions].filter((version) => deprecated?.has(version) !== true);
    }
}

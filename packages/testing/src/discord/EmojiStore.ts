import type { APIEmoji, APIUser } from 'discord-api-types/v10';

export type NewEmoji = Pick<APIEmoji, 'name' | 'animated' | 'roles'>;
export type StoredEmoji = APIEmoji & { readonly id: string };

// the owner is a server's id, or the application's id for its own emojis
export class EmojiStore {
    private readonly byOwner = new Map<string, StoredEmoji[]>();

    constructor(private readonly bot: APIUser) {}

    public of(owner: string): readonly StoredEmoji[] {
        return this.byOwner.get(owner) ?? [];
    }

    public get(id: string): StoredEmoji | undefined {
        return this.byOwner
            .values()
            .flatMap((emojis) => emojis)
            .find((emoji) => emoji.id === id);
    }

    public has(id: string): boolean {
        return this.get(id) !== undefined;
    }

    public add(owner: string, id: string, fields: NewEmoji): StoredEmoji {
        const emoji = {
            id,
            roles: [],
            require_colons: true,
            managed: false,
            animated: false,
            available: true,
            user: this.bot,
            ...fields
        };
        this.byOwner.set(owner, [...this.of(owner), emoji]);
        return emoji;
    }

    public remove(owner: string, removed: StoredEmoji): void {
        this.byOwner.set(
            owner,
            this.of(owner).filter((emoji) => emoji !== removed)
        );
    }
}

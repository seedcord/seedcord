import type { APIEmoji, APIUser } from 'discord-api-types/v10';

export type StoredEmoji = APIEmoji & { readonly id: string; readonly user: APIUser };

export interface NewEmoji extends Pick<APIEmoji, 'name' | 'animated' | 'roles'> {
    readonly id?: string | undefined;
    // the server's owner by default, or the bot for an emoji of the application
    readonly user?: APIUser;
}

// the owner is a server's id, or the application's id for its own emojis
export class EmojiStore {
    private readonly byOwner = new Map<string, StoredEmoji[]>();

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

    public add(owner: string, fields: NewEmoji & Pick<StoredEmoji, 'id' | 'user'>): StoredEmoji {
        const emoji = {
            roles: [],
            require_colons: true,
            managed: false,
            animated: false,
            available: true,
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

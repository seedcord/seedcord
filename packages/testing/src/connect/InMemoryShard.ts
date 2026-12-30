import { SimpleShardingStrategy } from 'discord.js';

import type { GatewaySendPayload } from 'discord-api-types/v10';

// strings because discord.js replaces the WebSocketShardEvents enum from @discordjs/ws with its own
export interface ShardEmitter {
    emit(event: 'hello' | 'ready' | 'dispatch', payload: object): unknown;
}

export interface ShardLink {
    open(manager: ShardEmitter): void;
    close(): void;
    receive(payload: GatewaySendPayload): void;
}

type Manager = ConstructorParameters<typeof SimpleShardingStrategy>[0];

// the strategy that discord.js uses by default, without the websocket
export class InMemoryShard extends SimpleShardingStrategy {
    constructor(
        private readonly emitter: Manager & ShardEmitter,
        private readonly link: ShardLink
    ) {
        super(emitter);
    }

    public override spawn(): Promise<void> {
        return Promise.resolve();
    }

    public override connect(): Promise<void> {
        this.link.open(this.emitter);
        return Promise.resolve();
    }

    public override destroy(): Promise<void> {
        this.link.close();
        return Promise.resolve();
    }

    public override send(_shardId: number, payload: GatewaySendPayload): Promise<void> {
        // justified: a payload is plain JSON
        // eslint-disable-next-line unicorn/prefer-structured-clone -- discord.js sets some fields to undefined, and only JSON drops them like the real websocket does
        this.link.receive(JSON.parse(JSON.stringify(payload)) as GatewaySendPayload);
        return Promise.resolve();
    }
}

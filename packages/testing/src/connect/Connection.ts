export interface Connection {
    readonly receivesEvents: boolean;
    start(waitUntil: WaitUntil): Promise<unknown>;
    interaction(payload: object, waitUntil: WaitUntil): Promise<void> | void;
    event(name: string, data: object): void;
    webhookEvent(payload: object, waitUntil: WaitUntil): Promise<void>;
    request(request: Request, waitUntil: WaitUntil): Promise<Response>;
    stop(): Promise<void>;
}

export type WaitUntil = (work: Promise<unknown>) => void;

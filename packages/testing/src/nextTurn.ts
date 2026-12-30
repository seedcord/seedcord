// the real timer, saved before a test fakes the clock
const realSetImmediate = setImmediate;

export function nextTurn(): Promise<void> {
    return new Promise((resolve) => void realSetImmediate(resolve));
}

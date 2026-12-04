// String() throws on Object.create(null)
function messageOf(caught: unknown): string {
    try {
        return String(caught);
    } catch {
        return Object.prototype.toString.call(caught);
    }
}

export function asError(caught: unknown): Error {
    return Error.isError(caught) ? caught : new Error(messageOf(caught), { cause: caught });
}

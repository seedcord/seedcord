const ESCAPED_LT = '\\u003c';

// in a <script>, </ can close the tag early and <!-- can hide the real closing tag
export function scriptSafeJson(payload: unknown): string {
    return JSON.stringify(payload)
        .replaceAll('</', String.raw`<\/`)
        .replaceAll('<!--', `${ESCAPED_LT}!--`);
}

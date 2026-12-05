---
name: code-commenting-guidelines
description: Use this when writing, refactoring, or reviewing TypeScript code. Helps you decide whether to write a comment at all, and the answer is usually no. Covers the code fixes to try first, the four facts a name can never carry, and how a comment should sound once you write one.
---

# Comments

Most code doesn't need one. Fix the code first. When the reason sits outside the file and a name can't hold it, write it the way you would say it out loud.

For _how_ the line should read once you decide to write it, this skill and `writing-voice` both apply. That one covers word choice everywhere. This one covers whether the comment exists.

---

## 1. Try the code first

Try a comment last. Each fix below deletes the comment by making the code say the thing.

### Rename

```ts
// bad
// the running item count
let n = 0;

// good
let itemCount = 0;
```

### Move the words into a function name

```ts
// bad
// a quick tunnel hostname disappears when the process exits, clear the endpoint
if (kind === 'quick') await endpoint.clear();

// good
if (hostnameDiesWithProcess(kind)) await endpoint.clear();
```

The comment became the predicate name. Now it shows up at every call site and the compiler keeps it honest.

### Give the number a name

```ts
// bad
await wait(4000); // cloudflare needs a moment

// good
const DNS_PROPAGATION_MS = 4000;
await wait(DNS_PROPAGATION_MS);
```

A named constant covers the what. A comment above it can still state where the number came from. Section 2 covers that.

### Make the wrong call impossible

A comment reading "call `open()` before `stop()`" is a type problem wearing a comment. Return a handle from `open()` that `stop()` requires, and the ordering stops being something a reader has to remember.

Same for "do not pass an empty array here". Take a non-empty tuple type. Same for "only valid after init". Split the type into pre-init and post-init.

### Move the code next to what it explains

Two lines that only make sense together should be adjacent. A comment bridging thirty lines is usually a request to move one of them.

### Split the function

If a block needs a comment to say what it is, that block is a function and the comment is its name.

Once none of these apply, write the comment.

---

## 2. What a name can never carry

Four things. Everything outside this list is a code fix.

**A fact about someone else's system.** Discord, Cloudflare, Node, the browser, a spec, a wire format. You cannot rename your way to "Discord rejects a hostname it already rejected".

**Where an authored number came from.** Any timeout, retry count, threshold, or buffer size someone picked. The constant name states what it is. The comment says why that value and what happens at a different one.

**A workaround.** A bug in a dependency, a language trap, a limit of the type system. Say what breaks without it. The next person needs that to leave it alone.

**An invariant set up somewhere else.** "Sorted by `createdAt` before this point" when the sort happens in a different file. Anything the reader would have to open another file to know.

If your comment is none of these four, go back to section 1.

---

## 3. Sound like a person

Write the sentence you would say to someone sitting next to you at the keyboard. Read it back out loud. If it sounds like a form got filled in, rewrite it.

These are all fine. They are all different.

```ts
// cloudflare publishes the DNS record about 2.5s after the tunnel opens
await wait(SETTLE_MS);
```

```ts
// 240 tries at 250ms covers the 60s a cold edge takes
for (let attempt = 0; attempt < HOSTNAME_ATTEMPTS; attempt++) {
```

```ts
// keep this above the await because the exit handler fires synchronously
child.on('exit', onExit);
```

```ts
// base64 because toString stops at 36
function bigintToBase64(value: bigint): string {
```

```ts
// 4s is the shortest wait that stopped the NXDOMAIN caching. no idea why 2s fails.
const SETTLE_MS = 4000;
```

```ts
// the reverse of this is decodeBody
export function encodeBody(shape: CustomIdShape): string {
```

```ts
// adding a field kind here means adding it to isBounded too
function radixOf(field: CustomIdField<unknown>): bigint {
```

```ts
// node throws process-wide without a listener here
child.on('error', onError);
```

```ts
// discord's docs call this the interactions endpoint
const FIELD = 'interactions_endpoint_url';
```

```ts
// an empty piece means a truncated wire
if (piece === '') throw new InvalidCustomId('empty integer token');
```

Notice the range. Four words to fifteen. Some give a cause. Some state a fact and stop. One admits it does not know why.

### You are allowed to not know

If you measured something and cannot explain it, say that. "4s works, 2s does not, unclear why" is more honest and more useful than a confident guess, and it tells the next reader the number came from a test. A wrong reason stated cleanly is worse than an open question.

### Talk to the next person

A comment can address the reader directly. "if you change this, change X too" is a real comment and often the most useful one on the page. Vary the grammar, sentence structure, and voice in comments, like you would in a conversation.

### Write to the next editor, never to a reviewer

The reader is whoever changes this line six months from now. They want the fact.

A reviewer asking "why is this comment here" is a different person asking a different question. Answering that question inside the comment makes that comment fail its own test and purpose.

---

## 4. Write for the next editor

**Say what the line does that the code can't show, or what breaks if they change it.** Leave your debugging, measurements, and investigation terms out. Whatever you just worked out only helps if the next editor needs it too.

**The test, run it on every draft and after every rewrite.** Read the comment as someone who never saw the debugging. Each `this`, `these`, and helper name has to point at something on the lines around it. Then read any second clause. Keep it when it tells the reader what breaks or why. Cut it when the reader knows the same without it.

```ts
// the second half adds nothing, so cut it
// zero packs to one char, which means an empty block is a truncated body
// an empty block means the body was truncated

// the second half is the reason, so keep it
// a save after this imports a second copy of the framework and breaks the instanceof checks

// the number came from a benchmark, and the editor needs what it showed
// waiting on them took 100 reads on a 2ms backend from 3ms to 227ms
// waiting on them slows down a busy key on a networked backend
```

Never cut or split a comment only to get past a rule. Two facts that each belong to a different line go on those lines, which section 5 covers.

**Open with the thing on the line, then say why or what breaks.** The editor is already reading that line. Pick the connector that fits the second half. A reason follows `because`. What breaks when the first half doesn't hold follows `otherwise`. Either one can also take a second sentence, or be cut when the next line already shows it. Mix them across a file. Skip a connector with a second meaning, like `as` or `since`. [writing-voice](../writing-voice/SKILL.md#3-one-claim-per-sentence) has why.

```ts
// bad. the reader gets the background before the point
// codegen never runs for these test bots, so nothing types the members

// good
// these members aren't typed because codegen doesn't run for these test bots
```

Writing the cause first follows the order you worked it out in, and it's what produces `, so` in a comment. Vale treats `, so` in a `//` comment as an error. Fix the order. Swapping it for `, which` or `, and` keeps the cause first and only gets past Vale.

TSDoc reads like the docs it becomes, and there a consequence that follows a setup takes `, so`: "On a multi-route handler `this.params` is `never`, so match is the only way to read the decoded params." Vale only suggests a rewrite there. Rewrite when the `so` clause is what the reader came for, as in "Discord delivers dead resources on events, so a handler's own fetch can throw", where the reader wants to know their fetch can throw.

**When you catch yourself explaining why the comment is there, delete the comment.** If you want to justify the comment, it never earned its place. Catch that urge and you catch every version of the shape, whichever connective you used.

```ts
// two candidate comments welded together. either half alone would do
// every bot gets Guilds, which is why it is absent below

// two unrelated facts, joined by a connective that implies one follows from the other
// a type test pins these against the real enums, which keeps discord.js out of the build
```

Both were written by someone unsure the comment belonged. The comment on the same page with a hard external fact behind it came out in one clause without a connective.

---

## 5. Put it on the line it explains

Attach the comment to the one line whose reason is unclear, on that line or directly above it.

```ts
const BUTTON_STYLE_LINK = 5; // discord's wire value, stable since v8
```

A comment inline gets deleted with its line. A block at the top of a function gets out of date as the body changes underneath it because its sentences don't belong to any one line.

Keep a block comment only for something the whole function rests on, an invariant every line depends on or a wire format the whole body implements. `packages/custom-id/src/codec.ts:8` is a fair example because the format description belongs to the module.

Break a multi-clause header into per-line comments. Any clause that only restates its line disappears during the move, which is the point.

---

## 6. TSDoc

A TSDoc block needs a caller who would read the signature and still guess wrong. `export` is not that test.

- Public API gets full sentences and capitals.
- Anything reachable only through a package's `./internal` entry gets a `//` line or nothing. Read the `exports` map in `package.json` to tell.
- `@returns Whether the check passed` next to a declared `boolean` repeats the signature. Delete the tag. When every tag on a block does this, delete the block.
- A tag earns its place by mapping inputs to outcomes the types cannot express, for example which of `undefined`, `true`, and an object produces which result.
- Put every error a public symbol documents in its own `@throws` tag: the error class, then the condition. Two classes or two unrelated conditions get two tags. If the description or a `@param` mentions a throw, move it into a tag because readers miss it there.
- Skip `@internal` on a member when the whole class is already internal. The entry map states it and consumers don't read the tag.

---

## 7. Delete on sight

- Anything restating the line below it.
- Anything restating the name of what it's attached to, like a type, field, or function. A comment saying `BotImport` is "a file that the bot file imports" only repeats the name. Keep only what the name can't carry. An example is what `'all'` means on its `names` field.
- `// We do X here because Y`. The next line shows you doing X. Keep the Y.
- A comment explaining a type that sits two lines above. Fix the type name.
- Per-overload captions. One block on the implementation signature covers the family.
- Commented-out code.
- A comment that mentions a symbol that no longer exists. Every refactor leaves these. Grep the names you removed. A function that exists is fine to mention, and it is often the clearest subject a comment has.
- Bug history tied to one incident, except when the incident is why the code has its shape.

---

## The test

Cover the comment and read the code. Would a careful reader get it wrong?

- No, and a rename would fix it. Do the rename.
- No, it is already clear. Delete the comment.
- Yes, and the missing piece is one of the four in section 2. Keep it, on the line it explains, in your own voice.

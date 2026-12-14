---
name: writing-voice
description: Use this when writing or reviewing any prose - docs, READMEs, code comments, commit messages, PR descriptions, changesets, and chat replies. Covers who does what in a sentence, plain words, one claim per sentence, negation, and the test that tells a good rewrite from a worse one.
---

# Writing Voice

Write the sentence you would say out loud to another developer at the keyboard. This covers everything a person reads: a comment, TSDoc, an error message, a changeset, a PR, a guide page, and a chat reply.

**Write the simplest sentence that states the fact.** Say it out loud the way you'd tell someone next to you, and write that version. Following the rules below cannot make a bad sentence good.

Vale checks the word bans, the punctuation, and every shape that a pattern can match. Its rules are in [`tooling/prose/vale/Seedcord/`](../../../tooling/prose/vale/Seedcord/), and each one gives a fix with the hit. The Claude Code hook shows the hits after each edit, and the pre-commit hook blocks the errors. This file covers what a pattern can't judge.

## 1. Who does what

Run these on each sentence, in order.

1. **Find who does the verb, and put them first with an active verb.** "The client refreshes the token when it expires." A sentence that hides the actor, like "the token is refreshed", leaves the reader to work out what acted and whether they have to do anything.
2. **Check that the actor can really do it.** Could you write that function? `throws()`, `reads()`, and `stores()` yes. `wants()`, `knows()`, and `lives()` no. Write the mechanism in place of the picture. A company like Discord or Cloudflare is people and servers, so it can act.
3. **Don't write a garden path sentence.** If the reader has to go back and read a sentence again, rewrite it. This usually happens when a clause splits two words that belong together. "A read before the host resolves it throws" splits a subject from its verb. "It throws if you read before the host resolves it" reads once. Stacked `that` clauses do the same thing. "A file that the bot file imports, with the exports that the bot file reads from it" makes the reader hold three clauses at once. Putting a missing `that` back fixes one clause and stacks it on the next, so lead with the actor, or cut the clause that a name nearby already covers.
4. **Ask who the instruction is for.** When the reader has to do the thing, write it to them: "To read them, annotate `ctx`". A generic subject with a present verb reads as something the code does on its own. So does `you` with a plain present verb: "so you check the path in `fetch()`" reads as a fact about what already happens. When the reader has to write that code, say so with an instruction, `has to`, or `needs to`: "so you have to check the path in `fetch()`". Keep the plain present for a condition ("If you read the body…") and for what the sample on the page already does. When the reader may do something but doesn't have to, write `can`. "In middleware you read `this.settings` too" reads like a description of code on the page. "You can also read `this.settings` in middleware" tells the reader it's there for them.
5. **Point every `it`, `this`, and `which` at the right noun.** The reader attaches it to the closest noun that fits. When that's the wrong one, repeat the right noun.

The passive is fine when the actor is obvious or doesn't matter, and the active version reads worse. "This page is generated from the TSDoc" beats "The docs build generates this page from the TSDoc".

## 2. Plain words

A compressed noun phrase is shorter than the plain sentence it replaces and costs the reader more. Cut whole ideas. Keep common words. Three tests for every phrase:

- **Would you say it out loud?** "The gradient toward variety is zero" fails. "Nothing pushes toward variety" passes.
- **Did you invent the noun?** Two abstract nouns that name an idea you had a minute ago are jargon. Say what happens, with a verb. "Performs a validation of the payload" is "validates the payload".
- **Did you borrow it as a picture?** A word from another field that stands for what you mean makes the reader unpack it. Write the thing itself. A real term of the domain, like debounce, shard, or snowflake, passes.

**Keep a verb as a verb.** Don't turn a verb into a noun, like "a save", "a read", or "a reload". The noun hides the person who acts and needs extra words to say which one. "The CLI shows its restart card for a save that reaches the bot file" reads twice. "The CLI shows its restart card when you save a file that the bot file imports" reads once. Use the noun sparingly. It fits mostly when the code has a thing by that name, like the update event that the CLI sends, or when it's a common noun like "the build" or "a commit".

**Put the main fact first and the condition after it.** "`of()` returns the new instance after `seedcord dev` reloads the plugin" puts the fact first. Opening with the condition, as in "When `seedcord dev` reloads the plugin, `of()` returns the new instance", works once in a while. Opening sentence after sentence with "If X," or "When X," turns text into a list of rules. Open with the condition only when the reader would misread the result without it. The same holds when you fix a garden path. "Any field you leave out keeps its default" read twice, and "If you leave a field out, it keeps its default" fixed that by opening with the condition. "A field will keep its default if you leave it out" fixes it with the fact first.

## 3. One claim per sentence

Write the claim and end the sentence. Add a second clause only when the reader would get the first one wrong without it. Then pick the connector for how the halves relate. `but` contrasts, `so` gives a result, `because` gives a reason, and `if` sets a condition. `otherwise` gives what happens when the first half doesn't hold, and `and` adds more of the same. Pick a word with one meaning. `or` can offer a choice or give a warning. `since`, `while`, and `as` each have a second sense as well. A second-language reader then has to guess which meaning you want. The clearest version often doesn't need a connector at all. Write the consequence as its own sentence: "Mark it `override`. A version without it doesn't compile." Read the second half on its own to tell which one you have. Take "These files have to exist. Otherwise the plugin would turn an update for a missing file into a delete". The second half is about a missing file, which is the case the first half rules out. It doesn't explain why the first half is true, so `because` doesn't fit there. When none of them fits, write two sentences, and open the second with words that point back at the first. An instruction joined to its result by `and` reads as two facts: "Pass `true` and the getter throws". A result that the reader wants takes `to`, as in "Pass `true` to make the getter throw". A mistake takes `if`.

**A period ends the sentence, and the next sentence continues the thought.** Each sentence in a paragraph picks up the one before it, through a noun it repeats, an `it` or `that` pointing back, or a word saying how the two relate, like `so`, `that's why`, `for example`, `then`, or `though`. "Discord doesn't deliver webhook events in order. A removal can arrive before the install. Compare `sentAt`." is three facts in a pile. "The time matters because Discord doesn't deliver webhook events in order. A removal can arrive before the install it undoes, so compare `sentAt` when the order matters to you." is one argument. Read each paragraph whole after you write it and again after every fix. If you could shuffle its sentences without losing anything, it's a list, so add the joins. One join per sentence is enough. A repeated noun already counts as one.

A sentence that only points at another page breaks the same rule. "The guide has the upgrade steps" reads as stapled onto the paragraph because it only gives a location. Say when the reader would go there and what they do with it, and put the link on the words for that thing: "Whenever a new 1.x comes out, you can follow the upgrade steps I put in the guide." When the reason comes first, end the sentence by sending the reader there: "`Cooldown` takes a few more options, so check its own page out." A flat "so it gets its own page" gives them nothing to do. A rewritten pointer still has to join the sentence before it. After "every open tab reloads once the bot has loaded the change", the line "Some of your bot's files need a restart instead" opens a new topic. "That only works for the files that the bot can reload in place though" picks the reload back up before it adds the exception. Put each pointer where the reader meets its subject. Two pointers about different things in one closing paragraph read as glued together, so move one up to the section it belongs to.

Put a comma only where you'd pause out loud. That covers an aside, a list, and the end of an opening condition. When only a comma joins two full clauses, that's a splice, so make the comma a period. Leave the comma out in these spots:

- before a `because` that the sentence needs: "Read the body with `text()` because GitHub signs the exact bytes."
- before a short `and` that joins two halves of one thought: "Declare the fields once and the handler gets them back typed."
- before `otherwise`: "Make sure to do both otherwise Discord will close the connection." If the sentence already has a comma, the `otherwise` clause would need a second one. End the sentence there and put `otherwise` last in the next: "When using npm, put the flags after a `--`. npm won't pass them on otherwise."
- before a `so` that means "so that": "seedcord packs the fields tightly so more of them fit."

Keep the comma before a `so` that gives a result because you pause there out loud. That covers a result with its own subject ("The bot is offline, so Discord shows an error") and one that turns into an instruction ("Discord shows the token only once, so copy it right away"). Without the comma, the reader takes the result for a purpose.

- between two phrases of one idea: "seedcord logs the error with the method on your plugin's logger." Adding ", with the method," in the middle makes the reader stop twice in one thought.

Parentheses work well for a short aside the reader can skip, like a default, a unit, or a quick example. "The client waits (3 seconds by default) before it sends again" still reads whole without the aside, and the reader sees where the extra fact starts and ends. A pair of commas makes them look for that. Keep the aside short. A full clause belongs in its own sentence.

Read the block as a whole. A person writes unevenly: some sentences end in four words, and one runs long because the thing was hard. Two sentences in a row with the same length and the same turn mean rewrite one. It's also a tic when one small word does the same job over and over. `too` meaning "also" is the common one. Swap in `also` or `as well`, or fold the fact into the sentence before it.

## 4. Say what is

Write what the thing does or what's true, and give the condition in place of a selling point. "On a 429 the client waits `Retry-After` seconds" beats "retries without any manual wiring". Negation is normal English, so negate the verb: "doesn't write a log file". When one plain word already covers it, use the word: "unlisted workspaces" beats "workspaces that aren't listed". A sentence that repeats the one before it in reverse gets deleted.

Plain present is for what happens every time. Use a modal when the fact has one. `will` gives what follows a step, `should` gives advice the reader can skip, `could` or `might` gives something possible, and `would` gives a case that isn't the real one. Forcing one of those into plain present turns a guess into a rule.

What follows `otherwise` only happens if the reader skips the step, so it never takes plain present, even when Discord or the code would act the same way every time. Use `will` for the direct result ("otherwise Discord will close the connection") and `would` for what follows from it ("Otherwise seedcord won't find it, and the command would end up getting the default reply"). `would end up` fits a trap that the reader walks into.

## 5. The rewrite test

Compare every sentence to the simplest way to say the fact. Beating the old sentence isn't enough. A rewrite that's harder to read is wrong, even when it's shorter. A longer sentence that reads easier is better. Don't squeeze a sentence into a noun phrase to pass a rule, and don't stretch one into three clauses to get around a rule either.

Real rewrites from this repo:

<!-- vale off -->

<!--prettier-ignore-start-->

| Written | Rewritten |
| --- | --- |
| Tag a fragment that can't compile alone `plain`. | Tag a fragment with `plain` if it can't compile by itself. |
| Your checkout stays as it was, because the versioning runs in a temporary copy of `HEAD`. | It versions a temporary copy of `HEAD`, so it doesn't mess with your checkout. |
| An unlisted post builds at its url but stays out of the blog list. | An unlisted post gets a page at its url, but the blog list doesn't show it. |
| Anything the bot keeps in memory lives in one isolate, and two isolates keep separate records. | Each isolate has its own memory, so two isolates don't share records. |
| the config type of a bot with no wrangler config beside it | the config type for a bot without a wrangler config |
| Going global meant clearing `TESTING_GUILD_IDS`. | In production, leave out the guild IDs. |
| two classes and a helper they share | two classes and a shared helper |
| where the counts live | where the counts are stored |
| when every gate inside it refuses and each one sets a `summary` | (in the `summary` row) when every gate inside it refuses with a `Notice` that has it set |
| Before anyone can run a command, Discord needs its shape. | Before anyone can run a command, your bot has to send Discord its name, description, and options. |
| For those, you'd need to build suggestions as the person types. | For those, you should just build suggestions as the person types. |
| Otherwise the copy can stop matching, and your handler then reads its ids as stale. | Otherwise the copy can stop matching, and your handler would then read its ids as stale. |
| the changelog lists every name that the minor adds (under a list of what a minor adds) | the changelog lists everything that the minor adds |

<!--prettier-ignore-end-->

<!-- vale on -->

## 6. Chat

A reply in chat follows every rule above. Two or more named things go in a list. Acknowledge in as few words as you can, then give the content.

## The test

Read what you wrote once at speed. Rewrite every sentence where you stopped and started over.

Can a reader predict the exact behavior from the sentence, or do they only get an impression that something was said? If it's an impression, rewrite it as a fact, a step, or a failure. If a word makes the reader stop and work out what it means, replace it with the plain thing.

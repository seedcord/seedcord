---
name: guide-voice
description: Use this when writing or reviewing a page of the seedcord guide, anything under apps/guide/content. Covers when a page explains why, how it talks to the reader, the sentence rhythm it needs, the mechanics every page follows, and the two review passes a page runs before anyone reads it.
---

# Guide voice

A guide page teaches. Someone reads it on purpose to get a bot working, and they can leave at any point. They need two things from every page: what to type, and why it's shaped that way.

[`writing-voice`](../writing-voice/SKILL.md) applies here in full, and so do the Vale rules it points to. This file adds what's different on a guide page.

**The guide teaches people and coding agents to use seedcord.** Every sentence tells the reader what to do, what to type, or what happens to their bot. A sentence that only describes how seedcord works inside is a note for a maintainer. Turn it into what the reader does with that fact, or cut it.

**Write it like you're sitting at the keyboard with someone, walking them through using seedcord.** You're the only one talking. Put the steps in the order they'd do them, pick up each sentence from the one before, and stop once they have what they need. Answer the question they'd have right where they'd have it, without announcing it: "`'ping'` shows up twice, once on the decorator and once on the generic, because…" When a page has several samples, keep one bot running through them, and open each new sample from that bot's next need: "Our bot should also count how many messages people send and how many they delete. Let's add a second middleware for that:". Skip a roadmap of what the page will build. Don't write a scene. Write the parts that a reader looks things up in as plain reference because nobody reads those through. [The voice](#the-voice) below shows real rewrites. Read them before you write a page because a dry, compressed sentence can pass every rule after them and still bore the reader.

**Keep a reason in the sentence with its rule.** A reason attaches at a connective, so cutting the sentence at `because` or `so` deletes it. "This rule exists because pointer methods can modify the receiver" loses half its meaning when you cut it. A guide page explains more reasons than a comment does and keeps more of these joins.

**Describe seedcord as it works today.** Past tense reads as seedcord's history, as in "Finding the answer meant opening the guide". Release history like "the old build only compiled TypeScript" belongs in a changeset since new readers never had the old behavior. This rule only keeps history off the page. It doesn't force every sentence into plain present, so write each one in the form its meaning needs.

---

## The voice

These are real rewrites from the guide. The left column passed every rule in this file and still read like a spec.

<!-- vale off -->

<!--prettier-ignore-start-->

| Written | Rewritten |
| --- | --- |
| If you leave `build.start` out, the build exports the bot as a package instead. | You can leave `build.start` out to build the bot as a publishable package instead. |
| The sample registers `open-cache` in `Configuration`, before anything connects, and `close-cache` in `Disconnect`, the phase for closing external resources. [Plugin lifecycle] has a table of every startup and shutdown phase. | The sample registers `open-cache` in `Configuration` before anything connects. `close-cache` on the other hand is in `Disconnect`, the phase for closing external resources. You can find a table of every startup and shutdown phase in the [plugin lifecycle] page. |
| If a class there doesn't have `@RegisterEventMiddleware`, it still loads but never runs, the same as an event handler without `@RegisterEvent`. The `middleware-missing-register-decorator` lint rule flags the missing decorator while you write the class. | Make sure to add `@RegisterEventMiddleware` to every middleware class you want to run otherwise it'll get ignored by the framework. seedcord's eslint plugin flags this as well. |
| …you turn the intent on in two places. … If you flip only the portal switch, the text is empty. If you add only the client intent, Discord closes the connection with close code 4014. | …you need to turn the intent on in two places. … Make sure to do both otherwise Discord will close the connection with close code 4014. |
| Commit that file because a checkout without it fails your type check (`tc`) on every handler. Don't edit it by hand. The next codegen run overwrites it. | Make sure to commit that file because the typecheck (`tc`) needs it to, well, check the types. It's best to not edit this as seedcord will overwrite it the next time codegen finds a change. |
| With `Partials.Message` on, discord.js also emits an edit to a message it didn't cache. That edit runs the command again. | `Partials.Message` makes discord.js also emit an edit to an uncached message. That'll run the command again. |

<!--prettier-ignore-end-->

<!-- vale on -->

What the rewrites do:

- **They tell the reader what to do.** "Make sure to", "you need to", "you can … to …". The written column describes what happens and leaves the reader to work out the step.
- **They give the outcome.** "It'll get ignored by the framework" is what the reader needs. How the loader treats the class isn't.
- **They put one fact in each sentence.** The phase example splits four comma-joined facts into two sentences and joins them with "on the other hand".
- **They say what an option is for**, so the reader can tell whether they want it. A fact about how seedcord is set up gets the same treatment: "share one version number to make it easy for you to know which versions are compatible with each other".
- **They sound like a person.** Contractions, "Here's an example:", "You'll see that…", and a link worded as part of the sentence ("in the plugin lifecycle page").

Each of those phrases shows one way to sound like a person. Use one when it's how you'd say that sentence anyway. Then word the next one another way. If every fence opens with "Here's an example:" or every step with "make sure to", the reader hears the template by the second one. A phrase has more than one form, so vary inside it too: "make sure to import", "make sure you are importing", "make sure you've read up on". Plain verbs repeat the same way. Reference prose leans on "takes" for every option and argument. Mix in "accepts", "can be", "gets", or "you can put". The step markers repeat as well. Once a page has a "you'll need to", word the next step with "you have to", "you need to", "make sure you", or "you can", whichever fits it. "You can" only fits an option. A step the reader would forget, like registering a driver's type in `KvTypes` after adding methods, takes "remember to". Vary the wording across a page and across the pages of a tab. When two sentences repeat a phrase, reword the one that still says the same thing after the change. Trading "You should also leave trimming to `maxWidth`" for "Leave trimming to `maxWidth` as well" turned advice into a flat order. Rewording the sentence before it to "That's why it's best to put emoji…" kept both.

---

## 1. When a page explains why

Three sizes of why, each in a different place.

**Put a reason built on a mechanism next to the thing it explains,** in one or two sentences. Most reasons are this size.

> Every button stores its target page in the custom id, so a click still works after your bot restarts.

Give the mechanism when the reader acts on it or needs it to trust the rule. Otherwise say the outcome. "Make sure to add `@RegisterEventMiddleware` otherwise it'll get ignored by the framework" tells the reader what they need. "It still loads but never runs, the same as an event handler without `@RegisterEvent`" walks them through the loader to reach the same point.

**State what a feature is for when its heading doesn't already make that clear.** Write one or two plain sentences that state the problem as a fact, using the words a reader would search for. Open with a frame word, so the reader can tell that this page fixes it: `by hand`, `yourself`, `Without`, `With plain discord.js`, or an `if`.

> With plain discord.js, `getString('query')` hands back `string | null`, and you check for `null` each time you read an option.

After a frame, use `would` for what the reader does without seedcord. When that work is a chore, write `would have to`, so the reader feels what the feature saves them: "Without a shared list, you'd have to paste the same ids into every command file", or "By hand, you'd have to copy each emoji id into a constants file and keep it in sync yourself." Flat present there, like "you copy each id", reads as an instruction to go do it. Keep the present for a fact that's still true, like what discord.js returns.

Then answer it in the next sentence, repeat the noun so the reader can follow the join, and mark the turn from the problem to seedcord's answer: "In seedcord on the other hand, every option you declare becomes a getter on `this.options`". The turn can also lead with what the reader gets before the mechanism: "seedcord instead makes the problem clear at a glance. It checks each method against the interaction's current state before it calls Discord…". When the answer is a step, say how little of it is left, like "With seedcord, all you need to write is a function that opens the cache and another that closes it". "You need to write a function…" reads as one more chore. So does a bare "you set it _once_", and "you can just set it _once_ for the whole bot" fixes it. A short line after it can stress how little that is: "In seedcord, all you have to do is throw a `Notice`. That's quite literally it."

Don't write a scene, like an invented person, a made-up afternoon, "you've hunted for X before", or a story about what breaks six months out. Each makes the reader work through a picture to reach the fact. State the fact.

Rules for the problem sentence:

- **Ground it** in the guide or the code. The problem has to be one this feature solves, sourced from its declarations. A problem remembered from another library or made up to fit the feature is wrong, even when it sounds plausible. An opener once claimed plain discord.js splits a command across two files, and discord.js's own guide puts both in one.
- **Write the problem as what it costs.** "You can declare those types by hand, though you'd update them on every rename" offers the reader a choice and tucks the cost behind `though`. "Without codegen, you'd declare those types by hand and update them each time you rename a key" states the cost.
- **Give the verb to whoever acts.** "A second reply comes back rejected" reads as seedcord rejecting it. Discord rejects it, so write that.
- **In a problem sentence, use `would` only after a frame.** Without one, "You'd write your own wording onto that card" reads as advice. "The wording on that card is yours to replace" states what's true.
- **Leave a limit unframed when the reader still lives with it.** Discord still allows three seconds and still sends a click back as one string. A frame there promises a fix that nobody ships.

**Argue for the framework's shape on the page that teaches the thing,** near the top. Five exist, one for each thing seedcord asks a reader to do that needs defending:

1. Write classes with decorators, and write the route twice.
2. Subclass a base for a component.
3. Run a codegen step.
4. Send every reply and every refusal through one boundary.
5. Pick one of two transports.

Each one gets argued once, on its page. Whoever sends the content review fills in which argument the page makes.

### The shape of an argument

Four parts, in any order: the rule, the mechanical reason, the consequence, and the cost or exception, stated in the same place. The codegen page:

> An option's name and its required flag are arguments to method calls. Those calls run when something constructs the class. TypeScript reads the source of that chain without running it, so the name `query` only exists once the chain has run.
>
> `seedcord codegen` records those names for you. It imports every `.ts` and `.js` file under your commands folder, constructs each decorated class it finds, reads the JSON that class's builder produced, and writes what it found to `seedcord-gen.ts`.
>
> The cost is a generated file you commit.

Ground each part in the code before you write it. "Codegen reads those files" reads as static parsing, which is wrong because codegen imports and runs them.

**A forced decision and a chosen one argue differently.** Codegen is forced: TypeScript can't evaluate a builder call, so the page shows the limit, the tool that gets past it, and the cost. Subclassing a component base is a choice because nothing stops a reader building a `ContainerBuilder` inline. A page about a choice covers:

1. where the reader is right now, with the code they already write
2. the decision they're making
3. what the choice does to their code, carried to the payoff: "To reword the card, you change one line in `BanCard.ts`, and every handler that sends one gets the new wording"
4. what it costs
5. when to skip it

A list of the design's good properties skips all five and reads as marketing.

**Say which alternative lost when one was weighed.** The route is written twice, in the decorator and the generic. A single-declaration form was built and declined because a call in an `extends` clause reads as mixin machinery and go-to-definition opens a generated base. Where nobody weighed an alternative, give the reason and stop.

**When a surface has a judgment call, teach it.** Once a reader has a surface, they face a call about file placement, the choice between two shapes, and the later cost of today's choice. Write it only if skipping it would cost the reader something specific to this surface, and you can give that cost with a mechanism behind it. One paragraph at most.

> Keep that declaration in the file with the component that encodes it. Both sides read the field names off one `CustomId`, so a rename can't reach one and miss the other.

### Read the sample

After a fence, point at something in it: a value, a line, a token. "TypeScript reads the source of that chain without running it, so the name `query` only exists once the chain has run" works because `query` is in the fence above it.

Test: could the paragraph sit under a different sample without changing a word? Then it's written beside the code, and it needs to point into it.

Put the sentence saying what the code does right after the fence. Before the fence, keep only the rule or the question that the sample answers. After the fence, add only what the instruction before it didn't say. When the compiler already rejects a mistake, say so in one clause and skip the "make sure" step. Components had "Make sure the two match. The compiler will reject a mismatch otherwise." under a paragraph that explained the generic all over again. One sentence covered both: "`'container'` appears twice in the sample because the `super()` argument picks which builder seedcord constructs, and the generic gives `this.instance` that builder's type. TS will show you red squiggles if they don't match." Say a type error the way the reader meets it, in the editor, and skip "the compiler rejects". Show a hand-written version next to a sample with the same fields, so the comparison shows the real cost.

### Set up the problem with a small case

A short setup made of real names gives the reader something concrete to hold while the mechanism arrives. Open it with words that mark it as an example, like `Say`, `Suppose`, or `Let's assume`, keep it in present tense, and solve that exact case in the section:

> Suppose three handlers respond to `messageCreate`, and none of them should answer a muted member. Each handler repeats the same mute lookup. If you add a fourth handler and forget the lookup, it answers anyway.

It works best when the rule depends on order or covers several cases, like "Say a command costs one credit. Your gate deducts one, then a later gate refuses. The command never runs, but the caller still loses a credit."

A setup is different from a scene. A scene narrates the reader's own past, like "You've hunted for an emoji id before", so the reader has to read through it to reach the fact. A setup builds a case out of code that the reader is about to write. Vary the opener across the pages in one tab since every setup on a tab opening with `Say` reads like a template.

---

## 2. Talking to the reader

- **Contractions:** use them, like `doesn't`, `you'll`, and `it's`. A reader who scans past a `not` can't misread `don't`. Skip the odd ones like `mightn't've`.
- **`you`** is the subject for anything the reader does. If a page teaches a hard idea and never uses `you`, that's the failure. A reference table runs lower, and that's fine.
- **Mark a step that a person has to take.** Plain present tense reads as something that happens by itself, so keep it for what the code, Discord, or another system does without being asked. When nothing happens until a person acts, write `has to`, `needs to`, `make sure to`, or an instruction. For an optional step, write `you can … to …` with what it's for, as in "You can leave `build.start` out to build the bot as a publishable package". A step with a trap takes the step and then what breaks: "Make sure to do both otherwise Discord will close the connection". "Discord doesn't give the role back. The member claims it again" reads as if the claim follows by itself. "The member has to claim it again" means that nothing happens until the member does it. This covers anyone the page talks about: the reader, a bot's user, a server admin. It also covers a field that the reader sets in their own class. "when every gate refuses and each one sets a `summary`" hands the reader's step to a gate. The reader writes `this.summary` in their `Notice` subclass, so in the `summary` row write "refuses with a `Notice` that has it set". A bare `you'll` with a verb reads as a prediction. "You'll do every step in the portal" tells the reader what's coming, and "You'll need to do every step in the portal" tells them to do it. Keep the bare `you'll` for what happens on its own later, like "You'll paste it in when you create your project". Check for it when you turn a past-tense report into present tense. "The member claimed it again" was true of one test, and "the member claims it again" is a claim about every member.
- **Give a recommendation as one.** When the page has a reason to steer the reader, write the advice with `should`: "For those, you should just build suggestions as the person types". A `would` there turns the advice into a hypothetical, and the reader can't tell that the guide recommends it.
- **`we`** means the reader and the guide together, the way you'd talk while building something next to someone. Use it where the page moves to the next step: "We'll start with a `/ban` command that takes a user and an optional reason", "Now let's write the code that runs when someone uses `/ban`". Keep `you` for what the reader owns and types, like "your `bot.ts`" or "you need to commit that file". Never write `we` for seedcord's own design, like "we designed routes this way" because there it reads as the maintainers. Write "seedcord" there. **`I`** appears only in the Start tab's Philosophy section.
- **A question heading** is fine when the section answers that question. A heading that picks for the reader, like `Pick gateway if...`, is banned. `How to pick` covers both.
- **Talk like a person anywhere the page talks to the reader.** "Here's an example:", "You'll see that…", "You can find a table of every phase in the plugin lifecycle page", "by the way", and "on the other hand" all belong on a guide page. So does a short honest aside, like "It's a cool little trick Discord's docs don't mention". Common casual phrases like "which gets old fast" or "make sure you've read up on" stay too. A reviewer might flag one as an idiom that a second-language reader would trip on. Keep it unless the phrase is rare. Leave them off a reference table and off a policy page.
- **Leave out jokes, exclamation marks,** and any sentence that performs enthusiasm. A reader who learned English second misses most humour. A plain complaint about a real annoyance reaches them, and so does a plain aside like the one above.

---

## 3. Rhythm

**`because` for a reason, `so` for a consequence.** "Codegen writes the declarations, so a typo in an option name stops the build" is a consequence. "The route is written twice because the decorator and the generic are separate declarations" is a reason. The guide leans on `so` far more than `because`. Check each one.

**Aim for a spread on every page:**

- at least one sentence past 22 words, where the thing is hard
- several under 8
- no run of three in a row under 8
- at most one one-word sentence

**A paragraph is an argument, so every sentence joins the one before it.** [writing-voice](../writing-voice/SKILL.md#3-one-claim-per-sentence) has the rule and the forms that a join can take. A guide page breaks it more than any other text because the voice rules and the review fixes all work one sentence at a time. Each sentence passes on its own and the page still reads as facts piled on top of each other. Sections need the same join. The first line under a heading places the section against the one before it, like "In production, you set the same things by hand."

**When you cut a connector, vary the repair.** End the sentence and open the next one with a word that points back, open the second half with the connector its relation takes (`because`, `otherwise`, `if`), or use a relative clause. A result doesn't always need `so` either: ", meaning you only find out when it returns `null`" or "which means" joins it just as well. Cutting every `, so` to a period leaves a page of stubs. Folding clauses together to avoid a period gives the opposite problem: one sentence carrying four facts. Two sentences joined by "on the other hand", "also", or "so" read easier than one with a comma chain. Read the paragraph after each fix.

**Write a condition with `if` or `when` after the main fact.** "`ArraySource` opens the last page for a number past the end" hides the condition in a trailing phrase. "`ArraySource` opens the last page if the number is higher than the last page" reads once. Open with the condition only when the reader would misread the result without it. Opening sentence after sentence with "If X," or "When X," turns a page into a list of rules. Swap a position word like above, inside, or nested for what the code does, using the names in the sample.

**`where` points at a place.** For a condition, write `if` or `when`.

---

## 4. One word, one job

A word means one thing across the whole guide. `verb` meant a reply method on one tab and a store operation on another, so readers of both tabs learned neither. `card` fits the messages seedcord builds for you since `NoticeCard` is a container. For the reader's own components, write the name of what the code builds, or `component`.

Define a term the first time it's reachable in tab order. The tab's `meta.json` sets that order. If you can't find a good home for the definition, stop using the word.

A count or a correction tells you where to look, and you still judge each instance. "Instead, handle both in a single handler class" is right where the sentence above described the two classes, even though a sweep for `instead` caught it. Repeated words get the same check: when two sentences do different jobs, both can keep the words. When they do the same job, cut the weaker sentence whole.

---

## 5. The loop

Run these one at a time, and fix each pass's findings before the next one since every fix is a sentence nothing has checked yet.

1. Answer the questions in section 6.
2. Read the kit page, `apps/guide/content/dev/mdx-kit.mdx`. It holds every element a page can use.
3. Write the whole page in one pass.
4. Read `writing-voice` and this file, then fix every line they flag. The hook shows Vale's hits after each edit.
5. Read the whole page out loud as someone who has never seen it. Would a person explaining this sound like this? Would a second-language reader get through without re-reading? Check the spread from section 3, then check that every sentence joins the one before it. For each paragraph, also ask whether most readers would ever hit the case it covers. Cut a rare case, or trim it to the one line that a reader who hits it needs, because the TSDoc and the error message cover it. A note on which Bun addons crash was cut from the runtimes page this way. Cut a warning about a mistake that nothing on the page leads the reader into as well. A warning against typing the `dispatchMembers` field was cut this way because the samples leave that field untyped. Check every link to another page in the same read. Cut a sentence whose only job is "[Page] covers X", and put its link on words that a nearby sentence already needs. Run this step on every page, including the ones that only needed mechanical fixes.
6. Run both reviews in parallel, one Sonnet agent each, with [`PROSE-REVIEW.md`](./PROSE-REVIEW.md) and [`CONTENT-REVIEW.md`](./CONTENT-REVIEW.md). One pair can take up to four pages.
7. Fix what they find, then run step 5 again. When a finding shows code that looks like a bug, stop and tell the maintainer before you write the page around it. Never document the bug, and never change the code until they decide. A fix to one sentence often cuts its join, so reread the paragraph around every fix.
8. Read the page against the kit page once more, including every sentence you added during the fixes. Move each trap that's still in a paragraph into a warning callout, and each step for one group of readers into a note. Put optional advice in a tip when the reader can skip it without breaking anything, like ordering cheap gates before costly ones. Before you keep a warning, check that the guide teaches the pattern it warns about. A warning about database calls in a handler constructor made readers think seedcord wanted constructors, when no page asks for one. A sample has the same problem when it builds by hand something that seedcord or a first-party plugin already does. The middleware page opened a tracing span in `after()` while `@seedcord/plugin-otel` traces every dispatch. Pick an example that only the page's own feature solves, like releasing a lock, and leave the other feature out of the page. Then count how the page's sentences open and how often `also` appears. If an opener like "If you" or "You can" shows up three times or more, reword most of them, and do the same for `also`.

---

## 6. Answer these before writing

- **Who reads this page?** Someone who has built a Discord bot or is about to. They know JavaScript and Discord, and may know nothing about seedcord.
- **What do they already know?** Leave out anything you'd have to teach them to make a sentence clear unless the page is about that thing.
- **What's the one thing they need from this page?** Cut whatever doesn't serve it.
- **Does each feature's heading say what it's for?** Where it doesn't, the problem sentence from section 1 opens that section.
- **What call does this surface hand them?** Where there's a real one, write a paragraph about it. Where there's none, skip the paragraph.
- **What are all the ways to use it?** Open the declaration of every symbol the page teaches and read it whole. A variadic parameter, an overload, a generic that takes a union, and an optional argument are each a separate way to use the surface.
- **Which cases will they rarely hit?** Leave those to the TSDoc and the error message, which the reader meets when the case happens. Cover every way to use the surface, and the mistakes that a reader is likely to make. When a reviewer says a sentence misses a case, narrow the sentence until it's true. A list of exceptions on the page is the wrong fix.

---

## 7. Mechanics every page follows

The content review checks this section as a list. A page that breaks one of these still renders, which is why nothing else catches them.

- **The frontmatter `description` is one sentence of 100 to 160 characters about what the reader does with the feature.** It becomes the meta description, the link preview, the lede under the page title, and the first line of the page's Markdown copy. When a reader decides whether to open the page, this is all they see. A reader new to seedcord should get the gist from it alone. Lead with the task in the reader's words, and add the one detail that only this page has. "Upload files with a reply and show them in the message through a file, thumbnail, or media gallery component" tells someone in a search result that this is their page. The page's sharpest fact belongs in the body. "Discord hides an upload unless a component references it" is a fact the files page proves. Leave out a list of the sections since the table of contents already shows the headings and Google cuts a snippet at about 155 characters. The "from X to Y and Z" shape is that list in disguise, so rewrite it around the task. Keep a colon followed by a space out of it since the value is unquoted YAML. Backticks don't render in a description, so write a function name as `or()` to keep it from reading as the English word.

    Keep the description as wide as the page. If a rewrite aims at one reader's question, it can shrink the claim to that question. The combining page's description became "Let either the owner or a moderator run a command with or()", which reads as if gates only check roles. Put the reader's case in as an example beside the general claim. Mark it with `like`: "to let a command run when any one passes, like the owner or a moderator, or to group checks you reuse".

- **Headings and openers use the words that a reader types into search.** The guide's search matches meaning. It still misses a page whose words never meet the reader's. A search for how to stop spamming a command missed the cooldown page until it used the word "spam". Put the reader's word beside the precise term, so the page also turns up for a search on the term itself. It never narrows what the sentence covers. Adding "spam" to a sentence about limiting uses keeps the sentence true for every caller. Rewriting a heading or a description around one search question makes it cover only that question, which is the narrowing the description rule above warns about.
- **Link text reads as part of the sentence.** Pasting a heading in as a noun, like `as [Which language t uses](#which-language-t-uses) explains` or `a translation breaks one of the rules in [What Discord accepts](#what-discord-accepts)`, makes the reader parse a title mid-sentence. Link the words the sentence already needs: `as [this section](#which-language-t-uses) explains`, `breaks one of [Discord's naming rules](#what-discord-accepts)`. A page title is fine when it works as a noun, like `read [Scheduling jobs](/plugins/tasks-scheduling) next`. Filler link text is the opposite failure. `[Here's a sample](#...)` or ``[Read more about `files`](/build/data-files)`` tells the reader nothing about the link's target. Put the link on the thing the sentence is about, as in ``Add the folder to [`files`](/build/data-files)``.
- **Renaming a heading changes its anchor.** Search the guide for links to the old anchor and update them in the same change.
- **Give a seedcord symbol a `ref:` link on its first mention in prose.** `[BuilderComponent](ref:core/BuilderComponent)`, package segment then symbol. A fence tagged `hovers` already links its own tokens. A table links every symbol in it again since a reader can arrive at one row without the paragraph that held the first link.
- **Emphasis earns its place per word.** Italic stresses a word a reader would misread without it, as in "Routing reads the prefix _alone_". Use it for the guide's own opinion too, the stress you'd put on a word out loud: "and they don't _even_ need a privileged intent". When the stress runs over the words after it, italicize the whole run: "before anyone can _even click_". Words like `even`, `just`, `yet another`, and `indeed` belong on a guide page for the same reason: "there's yet another check to write even though you already know the value is indeed there". Bold marks a Discord UI label, like **Confirm**, or a list label. Most paragraphs don't need any. Bold italic marks the strongest stress, for the one point that a page is built around: "You can do the same thing in _one_ line by throwing, and that works _**from anywhere**_, even inside a helper". Use it sparingly, and only where it really helps the reader catch that point. On every page, it would stop standing out.
- **The import line shows on the first fence and gets cut on the rest**, with `// ---cut---` under it. A later fence keeps its imports when its symbols are new to the page. Start-tab pages keep imports on every fence. Prose around a fence can only name what the fence still shows since a cut hides those lines from everyone except the writer.
- **Tag each fence with the marker that shows its types.** `^?` when the prose is about one or two of them. `hovers` when the reader needs to explore a shape. It costs roughly five times the bytes and build time. `^|` when the reader asks what they can type here. A bare `twoslash` when the sample only needs checking. That covers most samples. Tag a fragment with `plain` if it can't compile by itself. The page fails to compile if a `ts` fence has neither tag.
- **Prose describes what the rendered page shows.** twoslash strips its markers (`^?`, `^|`, `// @errors`, `// ---cut---`) before the page renders, so a sentence pointing at one points at nothing. Point at what the reader sees, like the type under a line or the list of completions.
- **Fifteen twoslash blocks per page is the ceiling.** A page needing more than fifteen compiled samples is usually two pages.
- **One `^|` per fence.** Two markers in one sample break it. If a line ends in a dangling dot, the dot swallows the line below into that member access, and the second marker then resolves against nothing. Two questions want two fences. A failed marker throws at render and takes the whole page to a 500, so check any page carrying one in the browser before you move on. For an object key with nothing typed yet, end the line on a quote, as in `this.match({ '`. twoslash hands TypeScript the character before the caret as a trigger character, and `{` throws "Illegal value" while a space doesn't return anything.
- **Read the rendered list before writing the sentence above a `^|` fence.** The list holds what the type offers, which is often narrower than the prose assumes. `Commands.` offered the routes that are valid identifiers and left the slashed ones out, so a lead-in claiming it listed every route was false against the fence directly under it. Confirming the marker rendered is a separate question from confirming the sentence matches it.
- **When a cut hides trailing lines, use `---cut-after---`, and never put a trailing cut on a fence with `@errors`.** `---cut---` alone leaves the closing braces on screen with nothing above them, closing a block the reader cannot see. `---cut-after---` fixes that on a `@noErrors` fence. On an `@errors` fence any cut after the error removes the annotation while the page still returns 200. Show the whole enclosing class and cut only the import because cutting before the error is safe. After touching one of these, count `twoslash-error-line` in the rendered html, two per error. A line count misses a missing annotation.
- **A config key appears inside a real `new Seedcord({ ... })` sample**, on the page that teaches its subject, with any note as a `//` comment on the line.
- **A sample reads like shipped code.** Oxfmt prints a fence at 68 columns, so work done inline in a callback buries the lesson under four levels of indent. Pull it into a private method.
- **A sample builds components through `BuilderComponent`**, never a raw discord.js builder inline. A page about the framework teaches the anti-pattern if it uses the thing that the framework replaces.
- **A symbol whose type differs between the two transport packages takes a `<Callout type="transport">` that gives both types.** Check each member separately since one callout over a class does not cover a second member that differs on its own.
- **No page mentions an `./internal` entry**, or a symbol reachable only through one. Read the `exports` map in the package's `package.json` to tell. Point to the public surface and stop.
- **Keep inline code short.** Backticks do not wrap, so a full error message or a chained expression pushes past the column on a narrow screen. Use quotes, a fence, or a table cell.
- **A trap uses the exact error string as its heading**, so a pasted error hits an anchor. When two related errors share causes, like the global and the guild command deploy refusals, put what they share in one paragraph above both headings. Each heading then holds what differs for that error, in whole sentences that make sense when someone arrives at that anchor from a search.
- **A claim about Discord links Discord's docs, or comes off the page.** A limit, a threshold, or how the client behaves is Discord's to state. The content review can check a claim against seedcord's code. Nothing in the repo proves a claim about Discord, so an old page's line about Discord gets checked against Discord's docs before a rewrite keeps it.
- **A section that narrows the one above it takes an H3.** One option inside "Adding options" nests under that H2, so the table of contents shows which section it belongs to.
- **A callout takes whole blocks, including a fence.** Use the blank-line form: `<Callout type="warning">`, a blank line, the blocks, a blank line, the close.
- **A callout's type matches what it holds.** A warning holds a trap the reader will hit and break on, so a trap like that always gets a warning callout. A tip holds something optional, and a note holds context. Put a step that only one group of readers takes in a note, like "When using npm, put the flags after a `--`". In the middle of a paragraph, it interrupts everyone else. Keep a one-line fact with nothing to act on in prose. When most sections carry a callout, none of them stand out, so keep the ones a reader would regret skipping.
- **Don't copy a list that changes somewhere else.** If a page lists every first-party plugin or every tab by hand, someone has to edit it each time one is added. Nothing fails when they forget. Describe the set ("the first-party plugins that seedcord maintains") and link the page that holds the list.
- **Say where a feature helps a coding agent.** The guide also teaches agents, and many CLI features exist for them, like the flags that answer every `create-seedcord` question. A feature might let an agent or a script skip a prompt or read plain output. Say so right after the sentence about the feature: "That's how a coding agent or a script creates a project in one command." Check in the source how the command behaves without a terminal before you write it.
- **A page outside the Start tab works for a reader who hasn't read the pages before it.** Someone opens it cold from search or the sidebar, so it includes what it needs and links the rest. The Start tab is an ordered path and its pages do build on each other, which is how the core page opens on the ping handler two pages earlier.
- **No page's code sample depends on a prior page**, wherever the page sits.

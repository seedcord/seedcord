# Getting a change reviewed

You know how your own code works, so you won't notice when the kit is confusing. You also won't write the mistakes that other people make. That's why two other agents review each change:

- **The user** writes tests with the kit, like someone who just installed it. It finds confusing names, missing features, and tests that pass when they shouldn't.
- **The code reviewer** reads your code. It finds bugs, wrong docs, weak tests, and code that we don't need.

You need both because they find different problems.

## Steps

1. Create a folder outside the repo with a gateway bot, an http bot, and a Workers bot. Install your packed version of the kit in each, and check that their tests run.
2. Start both agents on Sonnet, which is good enough for most reviews. Before you hand over a big change, do one review with Opus. Don't run more than two agents at once.
3. Check each problem that they report. Reproduce it, or read the code yourself. They're wrong sometimes. In one review, an agent was sure that Discord refuses a url on a premium button, and a recording showed that it doesn't.
4. Before you fix a real problem, ask whether it's part of a bigger one. [These questions](../AGENTS.md#dont-let-the-scope-grow) help.
5. If you decide against a change, write the reason in [`DECISIONS.md`](DECISIONS.md). The next agent will then know about it.
6. Start again with two new agents and the fixed version. **You're done when neither agent finds a real problem.** If you fixed something, you need one more review.

Then show the maintainer a short table of what the agents found and what you did about it.

## What to tell both agents

Put these limits in each prompt:

> Don't change anything in the repo. Work in the folder that you got. Don't use `sed -i` or `perl -i`, and don't write files from the shell. Never contact the real Discord, and that includes `discordapp.com`. Don't read tokens, or `.env` files outside your folder. Don't connect to a real database. Don't commit, push, or post anything. Don't start other agents.

Also tell them that an empty report is fine. Agents make up small problems otherwise.

## What to tell the user

Tell it where to find the three bots, the kit, the guide, and [`DECISIONS.md`](DECISIONS.md). Don't tell it what you changed. If you do, it will only test your change. Ask it to do this:

1. **Guess first.** Write 15 real tests before reading any docs, five for each bot. Keep a list of the wrong guesses, and what the kit said about each. A wrong guess often means that a name is bad.
2. **Read the docs, then use every public method once.** Check that each one does what its docs say.
3. **Build two features for each bot and test them.** Write the tests three times: like a careful developer, like one in a hurry, and like a coding agent.
4. **For every test, ask two questions.** Can a working bot fail it? Can a broken bot pass it?
5. **Look at each method again.** Do we need it? Is its name right? What happens when you use it wrong?

It should compare the kit with [what we expect from it](../AGENTS.md#what-the-kit-is-for). Its report needs the code it ran and the real output, what we should delete, and what we should keep.

## What to tell the code reviewer

Give it the list of changed files and [`DECISIONS.md`](DECISIONS.md). Ask it to read each file from start to end, along with the code that uses it, and to look for these:

1. bugs, and wrong statements in comments and docs. It should run something to prove each one
2. anything that breaks the repo's skills: `code-quality`, `code-commenting-guidelines`, `writing-voice`, `guide-voice`, `tdd`, and `test-performance`
3. tests that would still pass if the code was broken
4. types and casts that we could remove. It can remove one in a copy and run `tc`
5. lists that someone has to update when Discord adds something
6. the same rule written in two places
7. code that one of our packages already has
8. anything that nobody needs

For each problem, it should give the file and line, the proof, a fix, and whether it checked the problem or only suspects it.

## Reviewing the guide

The `guide-voice` skill has two more reviews for guide pages. Do them last because each change to the API also changes the guide.

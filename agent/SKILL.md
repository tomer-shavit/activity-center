---
name: activity-center
description: Show the person your work on the Activity Center and get their answer there. Use when you need the person to look at work, answer a question or pick an option, and whenever they name the Activity Center.
---

`ac` below is the Activity Center's command. If `ac` is not found, or prints something that is not about the Activity Center, run `activity-center` with the same arguments.
`ME` below is a name you make up once for yourself, starting with `solo-`. Use the same name for `--mega` and `--agent`.

1. Run `ac start`. It does nothing when the Activity Center already runs.
2. Run `ac lane --mega "ME" --agent "ME" --task "<the goal>" --status working --line "<what you do now>"`. Run it again with a new `--line` when what you do changes.
3. When the work is ready for the person, run `ac card` and follow what it prints. Write the card to a file with `"mega": "ME"` and `"agent": "ME"`, and run `ac post <the file>`. Give the person the link it prints.
4. Run `ac listen --agent "ME"` as a background command of your shell tool. It waits for the person and ends when they write. It prints their words as JSON, or `[]` when they wrote nothing. Run it again every time it ends, until step 6.
5. When `listen` prints the person's words, act on them. Answer with `ac say --card <id> --text "..."`. Add `--approved` when they said yes.
   When you changed the work, also post the card again with the same id. It then shows the new work and waits for the person again.
   `listen` and `inbox` give each of the person's words once. `ac show <card id>` prints a card with everything written on it, and `ac show` lists the cards that wait on the person.
6. Run `ac done --agent "ME"` only after the person answered every card you posted. It takes your cards off the Activity Center, also the ones that still wait.

## Several features at once

Do each feature in its own git worktree. Post one card for each feature.

A manager that gives each feature to a worker agent:

1. Makes up one name for itself, and one name for each worker.
2. Tells each worker its own name, the manager's name, and to follow this skill with `--agent "<the worker's name>"` and `--mega "<the manager's name>"` in every command and on every card.
3. Reads what the person wrote to any worker with `ac inbox --mega "<the manager's name>"`, or waits for it with `ac listen --mega "<the manager's name>"`.
4. Passes the person's words to the worker they are for, or acts on them itself when that worker has ended.

One agent that does every feature itself uses one name, and one card for each feature.

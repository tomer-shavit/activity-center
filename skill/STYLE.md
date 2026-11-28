# Activity Center style

A card has one job: show one piece of work and get one answer.

## What goes on a card

- Show the thing itself, as large as the card allows.
- A card is not a message. Show the work. Never describe it in text.
- Text on a card is a few short lines. A link is a button.
- Show each fact once. The card's top bar already holds the title, the status and the question.
- Add a control only when the person can use it now. Put it where it acts.
- Options are numbered 1, 2, 3 in their order, and show that number. Key N acts on option N: give the option's control `data-key` with its number.
- A control that changes the whole card sits in the top bar. One that changes an item sits on that item.
- Put rare actions one click away, or leave them out.
- Use no legend where the item can name itself.
- Use no hint text. A control explains itself by its place, shape and label.
- A dead end shows what went wrong and one way out.
- A wait shows a spinner until it ends.

## Notes on a part

- A card that opens one part at a time shows it in the kit's side panel. Give the panel the card, the part's id and name, its place in the list, the number of parts and a step handler. The panel then shows a note box, and Back and Next.
- A note pinned on a pane waits in this browser with a hollow number. A note on a part waits in the part's note box. The open card's one answer button sits in the bar under the Activity Center, left of the count. While the card has waiting notes, it sends them all together. Otherwise it says Yes, or the card's action.

## How it looks

- Use only theme variables for colour, radius, font and shadow. Write no colour value.
- Green means added, good or approve. Red means removed or bad. Amber means changed or waiting on the person. Blue means selected or the card's main action.
- A card that asks a yes-or-no question gets its approve button, filled green, in the bar under the Activity Center. It turns into Undo for 1.5 seconds, then sends, and the Activity Center moves to the next waiting card. A card that asks the person to pick approves with its own filled blue button.
- Other buttons have no fill and no border until hovered.
- Show a state with a fill, a full border or a tag. Never with a stripe on one edge.
- Use the kit's blocks for a pane, a video, a switch and a side panel. The same thing looks the same on every card.
- The card stays still. Nothing moves, resizes or reorders unless the person did it.
- Anything that opens, closes or moves does so with a short ease, under 350ms.

## How it holds up

- Long text wraps or ends in an ellipsis. It never pushes a control away.
- A card with nothing to show says so in one line.
- A card with a thousand items scrolls inside its own area and stays fast.
- Stop pointer and wheel events inside any area that scrolls or takes clicks, so the Activity Center does not move under the person.

## Words

- Use the words the person would say. No tool names, no file names, no ids.
- A label is at most three words. A line of help is one sentence.

## Names

- Name a kind, a block and a field for what the person sees.
- One plain word. Two when one is not clear.
- No short forms and no made-up words.
- One name for one thing, everywhere.
- A block joins the kit when two kinds use it. Until then it lives in its kind's folder.

## Check yourself

1. Open the card in a browser.
2. Mark every rule in this file and in `~/.activity-center/STYLE.md` pass or fail.
3. Fix every fail.
4. Repeat until every rule passes.

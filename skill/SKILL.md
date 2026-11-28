---
name: activity-center-plugin
description: Add or change a plug-in of the Activity Center, the page where a person reviews an agent's work. Use when no card kind shows the thing the person must look at, and when the person gives feedback on how a card kind looks or behaves.
---

`CENTER` below is the Activity Center's folder, the one with `plugins/` and `server.mjs`. It is one level above this file's real location.

## 1. Check that you need one

1. Run `CENTER/bin/activity-center card`. It prints every card kind and its format.
2. A kind shows the thing itself: use it. Stop here.
3. Feedback on an existing kind: change that kind's folder in `CENTER/plugins/`, following sections 3 to 5.
4. No kind fits: make a new one. Go on.

## 2. Find the library

1. Search the web for open-source libraries that draw this thing in a browser.
2. Pick the one that is maintained, permissively licensed, and smallest for the job.
3. Read its docs for the one call that draws your input.
4. Install it in `CENTER` with `npm install <name>`.

## 3. Write the plug-in

1. Read `CENTER/plugins/note/` and `CENTER/plugins/model/`. `note` is the smallest plug-in. `model` shows how to wrap a library.
2. Read `CENTER/src/kit.js`. Build from its blocks before you write your own.
3. Make `CENTER/plugins/<kind>/plugin.jsx`. Its default export:

   | Field | What it is |
   |---|---|
   | `kind` | The name agents write in a card. One lowercase word, the same as the folder name. |
   | `does` | What the person does with it, in three words. |
   | `icon` | The paths of a 24px line icon. |
   | `color` | `{ bg, fg }`, each a variable from `CENTER/src/theme.css`. |
   | `View` | The card body. Gets `{ card, view, live, hot }`. |
   | `panes` | Optional. The areas a person can pin a note on. |
   | `about` | Optional. The item the person's next message is about. |
   | `seeNote` | Optional. The view change that shows a pinned note. |
   | `seeStep` | Optional. The view change that shows a step of the agent's walkthrough. |
   | `modes` | Optional. `(card, view)` returns true when the card offers Video or App. |
   | `asks` | Optional. True when the card body shows the question itself. |
   | `picks` | Optional. True when the card has its own answer button. The card then shows no Yes button. |

4. Make `CENTER/plugins/<kind>/server.mjs`. Its exports:

   | Export | What it is |
   |---|---|
   | `help` | The card format, as `CENTER/bin/activity-center card` prints it. |
   | `check(card)` | Optional. Returns why a card is refused, or nothing. |
   | `shown` | Optional. The card fields a person sees. A change to one clears old notes. |
   | `routes` | Optional. Handlers that serve this kind's files, at `/api/<kind>/<card id>`. |
   | `reels(card)` | Optional. The card's video files. |
   | `files(card)` | Optional. The card's other files, as `[{ of, key }]`. The Activity Center keeps its own copy of each. |
   | `reask` | Optional. The refusal an agent gets when it asks a new question in a message. Set it when a new question needs a new card. |
   | `sends` | Optional. True when an option may approve a message to a person. |

5. Add `CENTER/plugins/<kind>/style.css` only for what the blocks do not give you.
6. Change nothing outside `CENTER/plugins/<kind>/`, `package.json` and `package-lock.json`, except to move a block that a second kind needs into `CENTER/src/` and export it from `kit.js`.

## 4. Make it look right

1. Follow every rule in `STYLE.md`, next to this file, and in `~/.activity-center/STYLE.md`, the person's own rules.
2. Run its last section, Check yourself, before section 5.

## 5. Prove it

1. Start a separate Activity Center for this checkout. Set `CENTER_PORT`, `CENTER_UI_PORT` and `CENTER_FRAME_PORT` to free ports, `CENTER_FILE` to a scratch file and `CENTER_WAKE` to `off`. Run `CENTER/bin/activity-center start` with them. Run every later step with the same variables.
2. Post a card of your kind with real input.
3. Open the card in a browser, at the `CENTER_UI_PORT` you set. Use every control on it.
4. Post one card with far more content and one with the least. Open both.
5. Send a message from the card and read it with `CENTER/bin/activity-center inbox`.
6. Run `npm test` in `CENTER`.
7. Stop that Activity Center: `lsof -ti tcp:$CENTER_PORT,$CENTER_UI_PORT,$CENTER_FRAME_PORT -sTCP:LISTEN | xargs kill`.

## 6. After feedback

1. Name the general rule the feedback breaks.
2. Add that rule as one line to `~/.activity-center/STYLE.md`. Make the file when it is missing.
3. Fix every kind that breaks the rule. Change the plug-in, not the card.
4. Every card of that kind shows the fix after the page reloads. The Activity Center restarts itself after a change to a plug-in's `server.mjs`.

## 7. Change the Activity Center's look

Put the changed variables from `CENTER/src/theme.css` in `~/.activity-center/theme.css`. The Activity Center loads that file last. Change no other file for a colour, a radius, a font or the panel width.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png"><img src="docs/logo-light.png" alt="Activity Center" width="420"></picture></p>

One page where you review what your coding agents did and answer what they ask.

![Cards of each kind on the Activity Center](docs/demo.gif)

An agent posts a card when it needs you. The card shows the work itself: a before and after video, a diagram, a timeline, a table, a document, a 3D model, or looks to pick from. You answer on the card. The agent reads the answer and goes on.

## Get started

```
npm install -g github:tomer-shavit/activity-center && activity-center start
```

`ac` is the short name of `activity-center`. The first start:

1. Opens the Activity Center at http://ac.localhost:4747.
2. Links the `activity-center` skill into each of `~/.claude/skills` and `~/.agents/skills` that exists. A git checkout also links `activity-center-plugin`, the skill that builds a new card kind.

Then ask your agent: "Show me this on the Activity Center."

For several features at once, ask: "Build these features, each in its own git worktree, and show me each one on the Activity Center." Each feature gets its own row and card. It needs nothing but git: no Docker, no task tracker.

| You want to | Run |
|---|---|
| See one card of every kind | `ac demo` |
| Link the skills again | `ac setup` |
| Read every command | `ac help` |

For an agent that reads neither folder, put [agent/SKILL.md](agent/SKILL.md) in its instructions.

It needs Node 20.11 or newer. Two tools are optional:

| Tool | What the Activity Center does with it |
|---|---|
| `gh` | Lists up to 200 open issues of the current folder's repository for the built-in tasks module, and takes a card off the Activity Center when its pull request merges or closes. |
| `ffmpeg` | Refuses a video card whose video is stills put together. |

On a Mac, `ac` can run the system's own `ac` tool. There, run `activity-center` in its place.

## Post a card

```
ac card            # every card kind and its format
ac post card.json  # put a card on the Activity Center
ac inbox --agent "<row>"   # read what the person wrote
ac say --card <id> --text "..."   # answer on the card
```

A note the person pins or draws on a card reaches the agent with its place: the area of the card, the box they marked, the page the live app showed and the app's `data-testid` items at that spot. `ac help` lists each field.

A row is one agent's line on the Activity Center. An agent names its row with `--agent`. A manager agent that runs several workers puts its own name in `--mega` on each worker's row and card.

## Card kinds are plug-ins

Every card kind is one folder in `plugins/`. The Activity Center finds it by itself.

| File | What it holds |
|---|---|
| `plugin.jsx` | The kind's name, icon, colour and the card body. |
| `server.mjs` | The card format, its checks, and any file it serves. |
| `style.css` | Styles only this kind needs. Optional. |

A plug-in builds from the blocks in `src/kit.js`. `plugins/note/` is the smallest one. `plugins/model/` shows how to wrap a library.

When no kind shows the thing, `ac card` tells the agent to build the kind first. The new folder stays in `plugins/`, so every agent on this computer uses it from then on. An update of a global install replaces that folder. To keep your own kinds, run the Activity Center from a git checkout:

```
git clone https://github.com/tomer-shavit/activity-center && cd activity-center && npm install && npm link
```

`skill/SKILL.md` tells an agent how to add a kind. `skill/STYLE.md` holds the look rules. An agent adds the rule behind each piece of your feedback to `~/.activity-center/STYLE.md`, your own rules.

## Modules

A module plugs your own task source, sandbox system or agent wake into the Activity Center. It is one `.mjs` file. Its default export is a function that gets `center` and calls `center.tasks({...})`, `center.sandbox({...})`, `center.wake({...})`, or several of them.

The Activity Center loads modules in this order. For each slot, the first module that fills it wins.

1. Each path in `CENTER_MODULES`, separated by `:`. Use full paths.
2. Every `.mjs` file in `~/.activity-center/modules/`, by name.
3. Every `.mjs` file in a folder named `activity-center-modules` beside the Activity Center's folder, by name. A project that keeps the Activity Center in its repository puts its modules there. A global install skips this folder. The folder and each file in it must belong to you, and no one else may write to them. Otherwise the Activity Center skips them and says so.
4. Every `.mjs` file in `modules/`, by name. These are the built-in ones.

A module that fails to load, or that leaves out a function of its slot, stops the Activity Center. `ac tasks` prints the message, which names the file.

### Tasks

| Function | Returns |
|---|---|
| `list()` | `[{ id, title, url, state }]` |
| `get(id)` | One task in the same shape, with `body`. |
| `state(url)` | Optional. Without it the Activity Center asks `gh`. The state of a card's pull request: `'OPEN'`, `'MERGED'`, `'CLOSED'` or `null`. The Activity Center takes a card off when it is merged or closed. |

The built-in `modules/github-tasks.mjs` runs `gh` in the current folder's repository.

### Sandbox

A sandbox is a running copy of your app that a card's live pane shows.

| Function | Returns |
|---|---|
| `enter({ port, path })` | The path the pane loads first. |
| `start({ dir, name })` | Optional. `{ id, port, url }` of a new sandbox of the app in `dir`. A module may ignore `name`. |
| `stop(id)` | Optional. Nothing. It stops the sandbox. |
| `list()` | Optional. `[{ id, port, url, dir }]` |

The built-in `modules/local-sandbox.mjs` runs `CENTER_SANDBOX_CMD` in `dir` with `PORT` set to a free port. It waits up to 60 seconds for the port to answer and keeps its sandboxes in `sandboxes.json`, next to the Activity Center's data file. Its `enter` returns `path` as it is.

### Wake

A wake sends the person's words to an agent's thread when no agent read them within `CENTER_WAKE_SECONDS`. The command sends the thread id from `CENTER_THREAD`.

| Function | Returns |
|---|---|
| `send({ thread, text })` | A promise. It resolves when `text` reached `thread`, and rejects with the reason when it did not. The card shows that reason. |

No wake module ships. Without one, the Activity Center wakes no agent, and agents hear the person through `ac listen` and `ac inbox`.

### Example

This module signs a pane in before it opens the screen:

```js
export default center => center.sandbox({
  name: 'my-app',
  enter: ({ path }) => `/test/sign-in?next=${encodeURIComponent(path)}`,
})
```

Save it in `~/.activity-center/modules/my-app.mjs`. Then restart the Activity Center. With the default ports:

```
lsof -ti tcp:4748,4749 -sTCP:LISTEN | xargs kill
ac start
```

The Activity Center sends the pane only to a path inside the app.

```
ac tasks                          # every task
ac tasks <id>                     # one task with its body
ac sandbox start --dir . --name a # start a sandbox
ac sandbox list
ac sandbox stop <id>              # the id that start printed
```

Each prints JSON.

## Change the look

Every colour, radius, font and the panel width is a variable in `src/theme.css`. Put the ones you want to change in `~/.activity-center/theme.css`. The Activity Center loads it last.

## Keys

| Key | Does |
|---|---|
| `Y` | Press the green approve button. Inside a look written as HTML, `Y` and the number keys do nothing: click the card first. It turns into Undo for 1.5 seconds. Once the answer is sent, the Activity Center goes to the next card that waits, unless you are typing, working in a card's app, or have moved to another card. |
| `K` or `N` | Next card that waits, also from a diagram's or a video's own full screen. |
| `J` or `T` | Previous card that waits, also from a diagram's or a video's own full screen. |
| `Tab` | In a note or reply, send it to the sub-agent or to the main agent. |
| `Enter`, `⌘ Enter` | In a pinned note, add it to the waiting notes, or send them all now. A note with a picture, or for the main agent, goes now. Any answer on the card sends the waiting notes first. |
| `F` | Full screen, and back. |
| `S` | Open or close the side panel. On a card, opening it puts the cursor in the reply box. |
| `V`, `P`, `D`, `E` | Use the app, pin a note, draw, erase. |
| `I` | Open or close a card's details. |
| `A` | Switch a card between its video and its app. |
| `B` | Switch between before and after. |
| `1` to `9` | Show that look. On a decision card, pick that option. It shows Undo for 1.5 seconds. An option that sends a message asks "Are you sure?" in its place. |
| `←`, `→` | Previous or next look. In full screen, at the first or last look, or on a card with none, previous or next card that waits. |
| `0` | Show today, and back. |
| `Space`, `M` | Play or pause the video, sound on or off. |
| Hold `Space` | Play the video at 2x until you let go. |
| `[`, `]` | Step back or forward in the side panel. |
| `R` | Write a reply. `Escape` leaves the box. `Escape` right after closes the panel. |
| `L` | Open or close the list. |
| `W` | In the list, switch between waiting and all work. |

A key on a card acts only on the card in focus. On a card with several videos, the video keys act on the one clicked last, or on the one in full screen. A control gets its key from a `data-key` attribute. Write the key in lower case, write `space` for the space bar, and put a space between alternatives, as in `data-key="j n"`. A plug-in adds a key the same way. A control that also acts while its key is held gets `data-hold="<what it does>"`. A short press clicks it, and a hold sends it `holdstart`, then `holdend` on release.

Hold `Control` to see each key next to its button.

## Settings

| Variable | Default | What it sets |
|---|---|---|
| `CENTER_UI_PORT` | 4747 | The page. |
| `CENTER_PORT` | 4748 | The API. |
| `CENTER_FRAME_PORT` | 4749 | The proxy for live app panes. |
| `CENTER_FILE` | `~/.activity-center/center.json` | Where the Activity Center keeps its data. `server.log` beside it holds the server's output. A card taken off the Activity Center leaves this file 30 days later, with its messages. |
| `CENTER_WAKE` | on | `off` stops the wake module from waking an agent's thread. |
| `CENTER_WAKE_SECONDS` | 20 | How long the Activity Center waits for an agent to read the person's words before the wake module wakes a thread. |
| `CENTER_THREAD` | none | The agent's thread id. The command sends it, and the wake module gets it as `thread`. |
| `CENTER_LISTEN_MINUTES` | 110 | How long `listen` waits before it ends. |
| `CENTER_MODULES` | none | Module files to load first, separated by `:`. |
| `CENTER_SANDBOX_CMD` | none | The command the built-in sandbox runs to serve your app on `$PORT`. |

## Who can reach it

The Activity Center listens only on this computer. It has no sign-in. Any program on this computer can post a card, read the Activity Center and answer as you. A card shows pages and files that an agent chose. Run it with agents you trust.

Report a security problem as [SECURITY.md](.github/SECURITY.md) says.

## Test

```
npm test
```

## Contribute

See [CONTRIBUTING.md](.github/CONTRIBUTING.md).

## License

MIT. See `LICENSE`.

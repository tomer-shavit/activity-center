# Security

## Report a problem

Open a private report: https://github.com/tomer-shavit/activity-center/security/advisories/new

Do not open a public issue for a security problem.

Include the version or commit, the steps, and what an attacker gains.

## What is in scope

The Activity Center runs on one computer and has no sign-in. Any program on that computer can post a card, read the Activity Center and answer as the person. That is by design and is not a security problem.

These are security problems:

- A web page on another site that reads or changes the Activity Center.
- Another computer on the network that reaches the Activity Center.
- A card that runs a script in the Activity Center's own page.
- A page shown inside a card, other than the card's live app, that answers a card.
- A request that reads or writes a file the card did not name.

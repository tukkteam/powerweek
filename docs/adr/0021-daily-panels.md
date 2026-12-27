# 0021. A panel for a recurring weekday

Accepted, 2026-12-27. Issue #22.

The default grid remains the source for every weekday without an override. A person can change order, size and visibility together, so we store complete overrides. At most seven grids of 24 places fit. This keeps edits to the default independent from existing overrides and keeps the data and appearance of each module shared.

A manual change affects all days sharing the current grid. Two custom panels share when their places match. The default has its own group. Returning a custom grid to the default removes its override. Giving all seven days the same custom panel makes it the default.

The receipt lets the person narrow a gesture to one day. The client replays that gesture against its starting document, checks the saved version and writes the result in one save. After a scope change, Undo restores the original document with the same version check. Intermediate revisions remain in history. This allows other devices to see the broader edit until the scope changes. Explicit voice commands apply directly to the days named.

Deploy the validation migration first. Existing plans need no rewrite. Once a person saves an override an older build cannot read their plan.

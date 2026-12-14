## Context

The VO screen has less room than the browser. The settings for all slots took a row away from the list even when the operator only wanted to choose a spool.

## Goals / Non-Goals

Keep selection and registration separate. Leave spool ownership, confirmation and weight commands unchanged.

## Decisions

Use the existing settings rows in one dialog. Back from the weight keypad returns to that dialog. Show only real spools in the list. Use the existing list request to retry a failure and clear a search locally when it hides the results.

## Risks / Trade-offs

The fixed actions take space but keep the choice to stop tracking available after a scroll. Clip row touches to the same bounds as the visible list.

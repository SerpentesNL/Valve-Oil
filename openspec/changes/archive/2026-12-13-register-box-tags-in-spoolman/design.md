# Box tag registration

## Context

The accepted two-poll read is the only source of slot identity. The browser and screen already issue `VO_SPOOLMAN_SLOT` and show assigned and missing spools. The guarded Moonraker patch owns the connection. Spoolman 0.27.1 decodes OpenPrintTag for automatic creation, not the QIDI and vendor labels the Box reads.

## Goals / Non-Goals

Report scans independently of inventory creation. Reuse the Box decoder, the two pickers and Spoolman accounting. Do not send raw blocks, make the UIs readers, invent a measured weight or change the printer's material profile.

## Decisions

- Carry the profile and colors of the accepted block and the original vendor identity when available. Keep the UID in memory, never in G-code, saved variables or logs. Derive a reader per printer and slot pair.
- Send a native scan, distinguish no match from unavailable, and retain the guarded legacy lookup for servers without scan support. Honor spool ownership over local guesses and never steal a filament tag.
- Opt in once through the existing slot command. Use a configured gram weight or prompt in the console for just the missing grams. The same command serves a one-off weight or links a chosen spool. Both pickers use the same assignment path, so neither needs a separate inventory writer.
- Serialize registration in Moonraker. Recheck the read before writes, distinguish repeated reads of the same UID and reject late results. Reuse exact catalog matches, set the initial weight only on creation, and verify tag ownership before assignment. Use the supported printers’ 1.75 mm diameter and material density estimates for new filaments.

## Risks / Trade-offs

Creation and linking are separate Spoolman calls. Record an in-flight marker scoped to the inventory and tag before creating a spool, then its ID for link recovery. If no ID came back, require manual reconciliation rather than risk a second spool. Never delete inventory as rollback. Independent printers cannot transact together. The operator should register a new spool on one printer at a time.

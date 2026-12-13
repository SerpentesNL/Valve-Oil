## Context

One Box reader covers two slots. In one scan it saw one tag 37 times and another three times. Neither count identifies a slot.

## Goals / Non-Goals

Read an unfed spool without using the filament path. Do not replace QIDI detection, change the loaded spool or write a tag.

## Decisions

Klipper advertises eligible slot indices in `vo_box_rfid.scan_slots` and rechecks the inlet, saved ownership, reader and motion guards before and during the turn. `VO_BOX_RFID_SCAN SLOT=n RUN=r` requires the current job counter. The new job has action `scan`, test false and a fresh `scan_id`. Keep full UIDs private. Only `VO_BOX_RFID_ACCEPT SLOT=n SCAN=id TAG=hash` for a current, completed scan can deliver a slot read, once. Discard superseded or expired results. Both clients use the job subscription, never replay commands and never preselect a tag. Preserve normal controller reads for fed slots.

## Risks / Trade-offs

The operator may not recognize the spool. Show the shared reader warning and allow dismissal even for one tag. Leave inventory lookup and creation to the existing accepted read handler.

# Design

## Context

Files masks the edges of a list. Other pages borrow that mask but handle touch targets separately. Three Box views also draw a scrollbar.

## Goals / Non-Goals

Give lists one place to limit movement and clip scrolled rows. Keep each page’s choice of direction, row size, fixed actions and gesture ownership. Leave sliders and progress indicators alone.

## Decisions

Move the mask out of Files and clip the same rows’ touch targets with it. Share bounded drag updates across pages, preserving whole-row movement for Objects, Time zone and Timelapse. Remove the Box bars and the painted scrollbar from the touchscreen mockup.

## Risks / Trade-offs

A misplaced clip could swallow a fixed button or let a hidden row take a tap. Clip only targets recorded for the moving content. Keep the existing fades on Time zone and Timelapse.

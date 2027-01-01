# PUSH 2027 design

The light and dark PUSH 2027 mockups define the presentation. The browser supplies its own system chrome. Display actual totals, targets and milestones from the app.

## Visual language

- Cobalt marks actions and selection, green marks completion, and orange marks added reps and the goal line, always with a sign or label. Light surfaces are pearl and dark surfaces near-black navy.
- Glass is for the phone dock and the log sheet only. Everything that scrolls is solid, which keeps scrolling smooth. The orange ribbon appears on Today only.
- System sans-serif with tabular numerals. Icons live in `src/Presentation.tsx`. All styles and tokens are in `src/app.css`, in the order listed at the top of that file.

## Layout and interaction

- Today is about one thing: a ring of today's reps against today's target, and one large Add set button. The yearly total, the optimizer, the week, sets and energy follow.
- The optimizer is one line. **Fix it** or **Details** opens the days, the apply button and the full breakdown.
- Five destinations: Today, History, Plan, Stats and Settings. Old `#log`, `#goal`, `#achievements` and `#backup` links open the screen that now holds them.
- Every set goes through the log sheet. A preset logs in one tap. The counter, date, variation and note cover the rest. Undo is offered for six seconds after each set.
- Plan asks for the goal, daily start, daily increase and rest days. Limits, plan style and recovery ranges are under Advanced, which opens by itself until limits are set. Applying a plan still needs the review box and the confirm button.
- Stats shows one graph at a time, then milestones. Energy, records and full-year graphs are under More stats. Every graph has an exact table.
- The sync label in the header says Synced only when the cloud copy matches what is saved in this browser.

## Motion

- Transform and opacity where possible, with a spring for movement and a plain ease for everything that fills. Helpers are in `src/Motion.tsx`.
- The ring fills, digits roll, and the added amount pops out after each set. Confetti marks reaching the daily target, and a medal marks a milestone. Neither rewards going past a target.
- Screens slide in from the side you are moving towards. Graph lines draw and bars grow when shown.
- Reduced motion removes all of it. Reduced transparency and increased contrast replace glass with a solid surface. Forced colors keep structural marks visible.

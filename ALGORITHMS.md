# Progression and statistics

The schedule starts on the current local civil date, clipped to the 2027 calendar. Days before that point retain their confirmed targets. Record dates are explicit local date keys and Monday-based weekly buckets use ISO week rules. The annual goal affects the remaining allocation budget after recorded volume and manual commitments.

Both limits and a starting per-training-day baseline must be positive to generate targets. The model proposes a per-day envelope. Constant keeps the baseline. Linear adds the specified increment per eligible training date. Weekly adds it per eligible ISO week. Nonlinear scales the increment by the integer square root of eligible days. Custom uses calendar overrides. Adaptive uses recent actual training volume, conservatively capped by the progression envelope. Recovery reduces every fourth training week in addition to explicit reductions. Monthly places an upper budget on each configured month's additional volume.

Rest days, temporary pauses and recovery ranges reduce capacity before allocation. Energy choices do not (see below). Overlapping reductions use the smallest percentage. Logged volume consumes day and week capacity. Manual requests reserve space before generated targets. If an override conflicts with limits or recovery, the review identifies the issue and blocks confirmation, preserving the user's saved choices for correction.

The allocation uses an integer convex objective to retain targets close to each day's model envelope. For each capped group, binary search finds the common deficit needed to fit its budget and a stable chronological pass settles integer ties. The engine applies this to weeks, optional monthly budgets and the annual remaining gap. Weekly limits remain satisfied after subsequent reductions. These successive projections optimise each stage independently. The year-end result is a conditional estimate based on existing sets and future targets. A gap between that result and the annual goal is shown as a shortfall.

## Energy levels

The choice for a date is stored in `checkIns` as `ready` (Good energy), `reduce` (Low energy) or `rest`, the values earlier versions, backups and cloud documents already use. Clearing it removes the entry. The suggestion is derived on display: the saved target, half of it rounded down, or zero. It never exceeds the saved target, changes no other date and adds no catch-up volume. A rest choice bridges a training streak like a scheduled rest day. Projections and the existing planned-volume charts still use the saved plan.

Earlier versions overwrote some targets and stored them as recovery days. Those originals are unavailable. Low energy keeps the saved target on all recovery days, so switching settings or removing a recovery range cannot cause a second reduction. Rest still suggests zero. No stored history is rewritten.

Analytics count sets on their recorded date and derive aggregates, highest days or sets, weekly and monthly records, goal dates and milestone dates. Averages include elapsed calendar periods, including periods with zero recorded volume. Scheduled rest days bridge training streaks without adding to their length. Edits and deletions automatically change these statistics.

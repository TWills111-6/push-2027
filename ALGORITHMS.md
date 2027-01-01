# Progression and statistics

The schedule starts on the current local civil date, clipped to the 2027 calendar. Days before that point retain their confirmed targets. Record dates are explicit local date keys and Monday-based weekly buckets use ISO week rules. The annual goal affects the remaining allocation budget after recorded volume and manual commitments.

Both limits and a starting per-training-day baseline must be positive to generate targets. The model proposes a per-day envelope. Constant keeps the baseline. Linear adds the specified increment per eligible training date. When the annual goal needs less than the full build, Linear keeps the baseline and daily steps and then holds level (150, 152, 154 and so on up to a steady top), because an equal cut from every day would start below the baseline. The other models keep the equal cut described below. Weekly adds it per eligible ISO week. Nonlinear scales the increment by the integer square root of eligible days. Custom uses calendar overrides. Adaptive uses recent actual training volume, conservatively capped by the progression envelope. Recovery reduces every fourth training week in addition to explicit reductions. Monthly places an upper budget on each configured month's additional volume.

Rest days, temporary pauses and recovery ranges reduce capacity before allocation. Energy choices do not (see below). Overlapping reductions use the smallest percentage. Logged volume consumes day and week capacity. Manual requests reserve space before generated targets. If an override conflicts with limits or recovery, the review identifies the issue and blocks confirmation, preserving the user's saved choices for correction.

The allocation uses an integer convex objective to retain targets close to each day's model envelope. For each capped group, binary search finds the common deficit needed to fit its budget and a stable chronological pass settles integer ties. The engine applies this to weeks, optional monthly budgets and the annual remaining gap. Weekly limits remain satisfied after subsequent reductions. These successive projections optimise each stage independently. The year-end result is a conditional estimate based on existing sets and future targets. A gap between that result and the annual goal is shown as a shortfall.

## Plan optimizer: making up missed reps

`src/catchUp.ts` compares finished days with the saved plan and previews how the gap could be shared. Viewing the preview saves nothing. **Add to plan** saves it and **Remove added reps** reverses it.

**Counting the gap.** Only dates before today with a saved plan count. Each adds `max(0, expected - logged)`. Going over a later target, or logging on a rest day, repays the gap, and the gap never drops below zero, so extra reps are not banked against later misses. A day marked Low energy or Rest expects its reduced amount. Today is never counted as missed, but added reps in today's target and reps logged beyond today's original target count as repayment.

**Sharing it.** A day is eligible when it is after today, is a training day with a target above zero, and has no edit, lock, weekly rest day, recovery range, or Low energy or Rest choice. Shares are equal whole numbers. Leftover single reps go to the earliest dates. A day stops at its daily limit and a week at its weekly limit, and the rest moves to days with room. Monthly targets cap the month in the Monthly model. Reps are never added past the annual goal. These limits are the user's own settings, not recommendations.

**The identity shown in the breakdown.** `gap = already covered by today or locked days + not needed for the goal + shared + no room`. Each row shows the original target, the plan's own step (Build), the added reps and the new target. Custom plans consist of edited days, so nothing is eligible and the gap is reported as having no room.

**No compounding.** `Data.catchUp` maps a date to the added reps inside its saved target, so `target - added` is always the original plan. Each preview and each past day's expected reps use that original. Applying replaces the earlier shares. Locking a day keeps its record. Typing, moving or replanning a target clears it. The field is optional and absent when empty, so older documents, backups and cloud copies remain valid. Older app versions drop the field when they save. If the targets are unchanged, sync restores it from the copy that still has it. If an older version also edited the plan, the record is lost and the remaining targets count as original, so update every device.

Confirming a new plan starts from the daily start on the current date, without added reps. When a linear build is under way, Plan fills the daily start with the next training day's own target, leaving out added reps and edited days, so a change mid-year carries on from the current level. The person can type a different start.

## Energy levels

The choice for a date is stored in `checkIns` as `ready` (Good energy), `reduce` (Low energy) or `rest`, the values earlier versions, backups and cloud documents already use. Clearing it removes the entry. The suggestion is derived on display: the saved target, half of it rounded down, or zero. It never exceeds the saved target, changes no other date and adds no catch-up volume. A rest choice bridges a training streak like a scheduled rest day. Projections and the existing planned-volume charts still use the saved plan.

Earlier versions overwrote some targets and stored them as recovery days. Those originals are unavailable. Low energy keeps the saved target on all recovery days, so switching settings or removing a recovery range cannot cause a second reduction. Rest still suggests zero. No stored history is rewritten.

Analytics count sets on their recorded date and derive aggregates, highest days or sets, weekly and monthly records, goal dates and milestone dates. Averages include elapsed calendar periods, including periods with zero recorded volume. Scheduled rest days bridge training streaks without adding to their length. Edits and deletions automatically change these statistics.

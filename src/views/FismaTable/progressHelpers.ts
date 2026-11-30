import type { ScoreProgress } from '@/types'
import { formatDateTime } from '@/utils/dates'

/**
 * Calls from this fiscal year on are judged on confirmed answers even after
 * they close (ztmf-misc#492). Earlier calls are imported history with no
 * confirmations, so they keep the answered count (ztmf#537).
 */
export const CONFIRMATIONS_TRACKED_FROM_FY = 2026

/**
 * Whether a call in this fiscal year is judged on confirmations once closed.
 * @param {number | undefined} fiscalYear - The call's fiscal year.
 * @returns {boolean} True for FY26 and later calls.
 */
export function tracksConfirmations(fiscalYear: number | undefined): boolean {
  return fiscalYear !== undefined && fiscalYear >= CONFIRMATIONS_TRACKED_FROM_FY
}

/**
 * Answers on file that were never confirmed this cycle.
 * @param {ScoreProgress} entry - The system's progress row.
 * @returns {number} Answered minus confirmed, never negative.
 */
export function unconfirmedCount(entry: ScoreProgress): number {
  return Math.max((entry.questionsanswered ?? 0) - entry.questionsupdated, 0)
}

/**
 * True when the system has no questionnaire this data call (no functions apply
 * to its environment). The backend intentionally returns these systems as
 * `0/0`; the frontend owns the display decision, and they are not actionable
 * triage items - there is nothing to nudge.
 * @param {ScoreProgress | undefined} entry - The system's progress row.
 * @returns {boolean} True when the system has zero applicable questions.
 */
export function hasNoQuestionnaire(entry: ScoreProgress | undefined): boolean {
  return !!entry && entry.questionsexpected <= 0
}

/**
 * Sort key for the Data Call Progress column. Ascending sort is the triage
 * order OpDiv Admins want, most-urgent first:
 *
 *   -1  not updated but HAS a questionnaire  (needs a nudge - top of the list)
 *   0..1 partially updated, by completion fraction
 *   1   fully updated (a complete system lands at exactly 1)
 *   1.5 no questionnaire applies (0/0 - nothing to do, not a laggard)
 *   2   no progress data (fetch failed or system not covered - unknown, last)
 *
 * The 0/0 (no-questionnaire) case is classified BEFORE the not-updated branch:
 * such a system is technically "not updated," but it has nothing to update, so
 * it must not sort to the triage top alongside genuine laggards.
 *
 * For a PAST call the "-1 needs a nudge" ranking is wrong - a closed call has no
 * updates to chase, so ranking by questionsupdated would sort every historical
 * row to the laggard top, contradicting its own Complete/Incomplete chip. Past
 * calls are ranked by completion (answered/total, ztmf#437) instead, never -1.
 * A past FY26+ call ranks by confirmed/total, matching its Unconfirmed chip.
 * @param {ScoreProgress | undefined} entry - The system's progress row.
 * @param {boolean} [isCurrentCall=true] - Whether the row's displayed call is
 *   the current/active one. Past calls sort by completion, not updates.
 * @param {boolean} [confirmationsTracked=false] - Whether the row's call is
 *   judged on confirmations once closed (see {@link tracksConfirmations}).
 * @returns {number} Sortable rank (see above).
 */
export function progressSortValue(
  entry: ScoreProgress | undefined,
  isCurrentCall: boolean = true,
  confirmationsTracked: boolean = false
): number {
  if (!entry) return 2
  if (entry.questionsexpected <= 0) return 1.5
  if (!isCurrentCall && confirmationsTracked) {
    return Math.min(
      Math.max(entry.questionsupdated, 0) / entry.questionsexpected,
      1
    )
  }
  if (!isCurrentCall) {
    // Coalesce before the arithmetic. The type says the field is always served,
    // but a response that omits it would otherwise produce NaN here, and a NaN
    // sort key compares equal to every other row, so the row lands in an
    // arbitrary position rather than anywhere meaningful. Treating a missing
    // count as zero ranks it with the genuinely unanswered, which is the
    // honest reading and matches what the cell renders.
    return Math.min(
      Math.max(entry.questionsanswered ?? 0, 0) / entry.questionsexpected,
      1
    )
  }
  if (entry.questionsupdated <= 0) return -1
  return entry.questionsupdated / entry.questionsexpected
}

/**
 * Tooltip line for the progress cell: the last-update time when there is one,
 * otherwise a state description that never contradicts the chip (an "Updated"
 * system with an unusable timestamp reads "time unavailable," not "no updates").
 * @param {ScoreProgress | undefined} entry - The system's progress row.
 * @param {object} [opts] - Display context.
 * @param {boolean} [opts.completed] - True when the cell shows a past-call
 *   "Complete" chip (ztmf#537). The current-cycle fallbacks below describe
 *   this-cycle activity, which is meaningless for a closed call, so a completed
 *   cell without a usable timestamp reads "Data call complete" instead.
 * @returns {string} Human-readable description of the cell's state.
 */
export function progressTooltip(
  entry: ScoreProgress | undefined,
  opts: { completed?: boolean; pastCall?: boolean } = {}
): string {
  if (!entry) return 'No progress data for this data call'
  if (entry.lastupdatedat) {
    const at = formatDateTime(entry.lastupdatedat, '')
    if (at) return `Last updated ${at}`
  }
  // No usable timestamp: describe the state without contradicting the chip.
  if (opts.completed) return 'Data call complete'
  if (hasNoQuestionnaire(entry))
    return 'No questionnaire applies to this system'
  if (entry.questionsupdated > 0) return 'Updated (time unavailable)'
  // Mirrors the chip's carried-forward split: answers exist but none count
  // as updated yet - awaiting confirmation, not missing. Current call only:
  // a closed call has nothing left to confirm.
  if (!opts.pastCall && (entry.questionsanswered ?? 0) > 0)
    return 'Answers carried forward from a previous data call - not yet confirmed'
  return 'No updates this data call'
}

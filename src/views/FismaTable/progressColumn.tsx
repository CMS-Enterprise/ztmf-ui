import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Tooltip from '@mui/material/Tooltip'
import type { ScoreProgress } from '@/types'
import {
  hasNoQuestionnaire,
  progressTooltip,
  unconfirmedCount,
} from './progressHelpers'
import { outlinedChipSx } from '@/utils/chipStyles'

// The laggard chips are outlined warning, which the palette paints too light
// to read as text; success clears AA already (ui#714).
const warningChipSx = outlinedChipSx('warning')

/**
 * Focusable tooltip wrapper for a progress state. tabIndex makes the content
 * keyboard-reachable so the MUI Tooltip opens on focus (hover-only tooltips
 * are invisible to keyboard users), and the aria-label gives screen readers
 * the full state in one announcement instead of a bare "12/41".
 * @param {object} props - Component props.
 * @param {string} props.tooltip - Tooltip text (also part of the accessible name).
 * @param {string} props.label - Short state description for the accessible name.
 * @param {React.ReactNode} props.children - The visual cell content.
 * @returns {JSX.Element} The focusable, labeled tooltip wrapper.
 */
function ProgressState({
  tooltip,
  label,
  children,
}: {
  tooltip: string
  label: string
  children: React.ReactNode
}) {
  return (
    <Tooltip title={tooltip}>
      <Box
        tabIndex={0}
        aria-label={`${label}. ${tooltip}`}
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 1,
          borderRadius: 1,
          '&:focus-visible': {
            outline: '2px solid',
            outlineColor: 'primary.main',
            outlineOffset: 2,
          },
        }}
      >
        {children}
      </Box>
    </Tooltip>
  )
}

/**
 * Cell body for the Data Call Progress column: an updated-count fraction
 * ("12/41") next to a status chip, wrapped in a focusable tooltip carrying
 * the last-activity time. Pre-populated answers carried over from the
 * previous data call do not count as updated - the fraction reflects genuine
 * edits this cycle (ztmf#299).
 *
 * "Updated this cycle" only has meaning for the current/active data call. For a
 * past call nobody has touched anything this cycle, so questionsupdated is 0 for
 * every system - showing "0/40 Not updated" wrongly reads a completed historical
 * call as missing (ztmf#537). A past call is judged on how much of it was
 * answered instead: fully answered reads as a neutral "Complete" chip, and
 * partially answered keeps the answered/total fraction with an "Incomplete"
 * chip, rather than the current-cycle Updated/Not-updated framing.
 *
 * States:
 *   - past call (isCurrentCall false), fully answered: neutral "Complete" chip;
 *     partially answered: answered/total fraction with an "Incomplete" chip.
 *     The orange laggard chip never appears off the active call. A past FY26+
 *     call also checks confirmations (ztmf-misc#492): fully answered but not
 *     all confirmed reads confirmed/total "Unconfirmed", and Incomplete's
 *     tooltip adds the unconfirmed count;
 *   - a system with no applicable questionnaire (0/0) renders a neutral
 *     "N/A" chip, not an orange "Not updated" one - it is not a laggard,
 *     there is nothing to nudge;
 *   - current call, any genuine edit: "Updated" (green);
 *   - current call, zero updates: "Awaiting confirmation" (carried answers
 *     exist) or "Not started" (none do), both warning-colored laggards. A
 *     response omitting the answered count reads as "Not started", the same
 *     way the past-call branch treats it as zero.
 * @param {object} props - Component props.
 * @param {ScoreProgress | undefined} props.entry - The system's progress row;
 *   undefined renders a dash (progress fetch failed or not covered).
 * @param {boolean} [props.isCurrentCall=true] - Whether the row's displayed call
 *   is the current/active one. Defaults true so callers without call context
 *   keep the original current-cycle rendering.
 * @param {boolean} [props.confirmationsTracked=false] - Whether the row's call
 *   is judged on confirmations once closed (FY26 onward).
 * @returns {JSX.Element} The progress cell.
 */
export function ProgressCell({
  entry,
  isCurrentCall = true,
  confirmationsTracked = false,
}: {
  entry: ScoreProgress | undefined
  isCurrentCall?: boolean
  confirmationsTracked?: boolean
}) {
  // The dash is decoration; the hidden text is the announcement.
  const noData = (
    <span>
      <span aria-hidden>-</span>
      <span
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
        }}
      >
        No progress data
      </span>
    </span>
  )
  if (!entry) {
    return noData
  }
  if (hasNoQuestionnaire(entry)) {
    return (
      <ProgressState tooltip={progressTooltip(entry)} label="Not applicable">
        <Chip size="small" label="N/A" variant="outlined" />
      </ProgressState>
    )
  }
  // A past data call is closed: "updated this cycle" is meaningless, so never
  // show the orange laggard chip here. But completion is answered/total, NOT
  // updated/total - imported and carried-over answers are answered yet never
  // "updated this cycle", so gating on updates would either drop them or,
  // worse, mask a partially-answered historical call as done (ztmf#437): a
  // fully-answered past call is a neutral "Complete"; a partially-answered
  // one shows an honest answered/total with an "Incomplete" chip.
  if (!isCurrentCall) {
    // Coalesce so a response that omits the count renders an honest 0/N rather
    // than a bare "/N": the fraction interpolates the value directly, and React
    // drops undefined from the output. Zero and missing describe the same state
    // to the reader.
    const answered = entry.questionsanswered ?? 0
    const unconfirmed = confirmationsTracked ? unconfirmedCount(entry) : 0
    const unconfirmedNote = `${unconfirmed} ${unconfirmed === 1 ? 'answer' : 'answers'} carried forward and never confirmed`
    const pastTooltip = progressTooltip(entry, { pastCall: true })
    if (answered >= entry.questionsexpected && unconfirmed > 0) {
      return (
        <ProgressState
          tooltip={`${unconfirmedNote}. ${pastTooltip}`}
          label={`Unconfirmed, ${entry.questionsupdated} of ${entry.questionsexpected} answers updated`}
        >
          <span>
            {entry.questionsupdated}/{entry.questionsexpected}
          </span>
          <Chip
            size="small"
            label="Unconfirmed"
            color="warning"
            variant="outlined"
            sx={warningChipSx}
          />
        </ProgressState>
      )
    }
    if (answered >= entry.questionsexpected) {
      return (
        <ProgressState
          tooltip={progressTooltip(entry, { completed: true })}
          label="Complete"
        >
          <Chip size="small" label="Complete" variant="outlined" />
        </ProgressState>
      )
    }
    return (
      <ProgressState
        tooltip={
          unconfirmed > 0 ? `${pastTooltip}. ${unconfirmedNote}` : pastTooltip
        }
        label={`Incomplete, ${answered} of ${entry.questionsexpected} questions answered`}
      >
        <span>
          {answered}/{entry.questionsexpected}
        </span>
        <Chip
          size="small"
          label="Incomplete"
          color="warning"
          variant="outlined"
          sx={warningChipSx}
        />
      </ProgressState>
    )
  }
  const updated = entry.questionsupdated > 0
  // Zero updates splits two materially different states: carried-forward
  // answers awaiting confirmation vs no answers at all - a blanket "Not
  // updated" read as data loss to ISSOs who had just reviewed everything.
  // Coalesce as the past-call branch does, so both branches read the count the
  // same way rather than one trusting the type and the other guarding against
  // it. A response that omits the count describes a system with nothing
  // recorded as answered, which is what "Not started" already says.
  const answered = entry.questionsanswered ?? 0
  const label = updated
    ? 'Updated'
    : answered > 0
      ? 'Awaiting confirmation'
      : 'Not started'
  return (
    <ProgressState
      tooltip={progressTooltip(entry)}
      label={`${label}, ${entry.questionsupdated} of ${entry.questionsexpected} questions updated this data call`}
    >
      <span>
        {entry.questionsupdated}/{entry.questionsexpected}
      </span>
      <Chip
        size="small"
        label={label}
        color={updated ? 'success' : 'warning'}
        variant="outlined"
        sx={updated ? undefined : warningChipSx}
      />
    </ProgressState>
  )
}

/**
 * The dashboard's top row, ordered by severity rather than by inventory.
 *
 * It used to be eight tiles of standing facts - systems, HVAs, High FIPS,
 * highest and lowest score - with the two alarming numbers (nothing started,
 * a third of the estate unscored) demoted to grey hint text underneath them.
 * A reader opening this page wants to know what needs doing, and the answer
 * was the smallest text on the screen.
 *
 * So the tiles lead with what needs action and go quiet and green when there
 * is nothing to chase. Two exceptions to the pure severity order:
 *
 *  - **Score range leads**, sitting immediately beside the hero, because it
 *    finishes the sentence the hero starts: an average says nothing about
 *    whether the systems behind it cluster or straddle three tiers.
 *  - Highest and lowest used to be two tiles. On a small assignment they name
 *    the same system twice, and when nothing is scored they are two em-dashes,
 *    so they are one range now.
 *
 * Every tile explains itself on hover. These are compressed counts with real
 * rules behind them - what "not started" counts, which systems a decline is
 * measured over - and a number whose rule is not stated is a number that gets
 * misread. The qualifiers that used to trail the tiles as fine print live in
 * those explanations now.
 *
 * @module components/ScoreSummary/SummaryKpiRow
 */
import Box from '@mui/material/Box'
import { colors } from '@/theme/tokens'
import KpiTile from './KpiTile'
import { scoreRange } from './scoreRange'
import {
  formatCompletionPct,
  type CompletionSummary,
  type OpDivSummary,
  type RiskSummary,
} from '@/views/OpDivDashboard/opdivAggregates'
import type { PairedDelta } from '@/views/OpDivDashboard/opdivTrend'

/** Anchor on the panel naming the systems with no progress. */
export const NOT_STARTED_PANEL_ID = 'opdiv-not-started'
/** Anchor on the panel naming the high-impact systems below the floor. */
export const RISK_PANEL_ID = 'opdiv-risk'
/** Below this many days left, the deadline reads as urgent rather than noted. */
const DEADLINE_URGENT_DAYS = 14

/** Panels the jump tiles open; a tile with no target here is not a button. */
export type KpiJumpTargets = {
  notStarted?: string
  risk?: string
}

const DEFAULT_JUMP_TARGETS: KpiJumpTargets = {
  notStarted: NOT_STARTED_PANEL_ID,
  risk: RISK_PANEL_ID,
}

/** Props for {@link SummaryKpiRow}. */
export type SummaryKpiRowProps = {
  summary: OpDivSummary
  completion: CompletionSummary
  risk: RiskSummary
  /** Paired movement vs the prior call - the source of the declined count. */
  delta: PairedDelta
  /** The baseline call the declined count compares against. */
  priorLabel?: string
  /** Whole days until the open call's deadline; negative once it has passed. */
  daysRemaining: number | null
  /**
   * What the row is scoped to, for the tiles that name it. Reused by the
   * system-scoped dashboard, where "this OpDiv" misdescribes the scope.
   */
  scopeNoun?: string
  /** Which panels the tiles may jump to. Defaults to the OpDiv page's. */
  jumpTargets?: KpiJumpTargets
  /** Replaces the default jump, for a host that must reveal the panel first. */
  onJump?: (id: string) => void
  /** Says where the jump tiles lead, replacing the default panel wording. */
  jumpNote?: string
}

/**
 * Renders the four alert tiles and the four standing-fact tiles below them.
 * @param {SummaryKpiRowProps} props - The summaries behind every figure.
 * @returns {JSX.Element} The KPI grid.
 */
export default function SummaryKpiRow({
  summary,
  completion,
  risk,
  delta,
  priorLabel,
  daysRemaining,
  scopeNoun = 'this OpDiv',
  jumpTargets = DEFAULT_JUMP_TARGETS,
  onJump,
  jumpNote,
}: SummaryKpiRowProps) {
  // The deadline is the reason "not started" is urgent, so it rides on that
  // tile rather than occupying one of its own.
  const deadlineNote =
    daysRemaining === null
      ? undefined
      : daysRemaining < 0
        ? 'deadline passed'
        : daysRemaining === 0
          ? 'closes within a day'
          : `${daysRemaining} day${daysRemaining === 1 ? '' : 's'} left`

  const notStarted = completion.notStarted
  // A view spanning FY26+ and older calls counts both measures.
  const doneWord = completion.measuresConfirmations
    ? completion.measuresAnswers
      ? 'updated or answered'
      : 'updated'
    : 'answered'
  const fmt = (n: number) => n.toLocaleString('en-US')
  // Splits every expected answer three ways, so the gap under 100% is named.
  const breakdown = [
    `${fmt(completion.questionsDone)} ${doneWord}`,
    completion.measuresConfirmations
      ? `${fmt(completion.questionsUnconfirmed)} unconfirmed`
      : null,
    `${fmt(completion.questionsExpected - completion.questionsAnswered)} unanswered`,
  ]
    .filter(Boolean)
    .join(' · ')
  const unscored = summary.unscoredCount
  const atRisk = risk.belowFloor.length
  const declined = delta.declined

  const range = scoreRange(summary)
  const notStartedJump = notStarted > 0 ? jumpTargets.notStarted : undefined

  // The composition behind the risk denominator, which nothing else on the
  // page states. Unrecorded flags are named rather than folded into the
  // negative - an unrecorded flag is not a recorded "no".
  const impactInfo = [
    risk.highImpact > 0
      ? `${risk.highImpact} high-impact ${risk.highImpact === 1 ? 'system' : 'systems'} in scope: ${summary.hvaCount} HVA, ${summary.highFipsCount} High FIPS.`
      : 'No system here is flagged an HVA or carries a High FIPS impact level.',
    risk.unknownImpact > 0
      ? `${risk.unknownImpact} ${risk.unknownImpact === 1 ? 'system has' : 'systems have'} an HVA or FIPS designation unrecorded, so their impact is unknown rather than low.`
      : null,
    risk.unscored > 0
      ? `${risk.unscored} high-impact ${risk.unscored === 1 ? 'system has' : 'systems have'} no score to judge, and are excluded from this count.`
      : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            md: 'repeat(4, minmax(0, 1fr))',
          },
        }}
      >
        {/* Beside the hero on purpose: the hero is the average, and the
            average alone says nothing about whether the systems behind it sit
            together or straddle three tiers. */}
        <KpiTile
          label="Score range"
          // Each end in its own band's color, so the tile shows the spread it
          // is describing. The tier is also named in the hint, so the reading
          // never depends on telling two fills apart.
          value={
            range.low ? (
              <>
                <Box component="span" sx={{ color: range.low.color }}>
                  {range.low.text}
                </Box>
                {range.high && (
                  <>
                    <Box
                      component="span"
                      sx={{ color: colors.neutral500, mx: 0.25 }}
                    >
                      –
                    </Box>
                    <Box component="span" sx={{ color: range.high.color }}>
                      {range.high.text}
                    </Box>
                  </>
                )}
              </>
            ) : (
              '—'
            )
          }
          hint={range.hint}
          valueColor={range.low ? undefined : colors.neutral500}
          info="The spread of scored systems, lowest to highest. Read beside the overall score: the same average can come from systems clustered together or from a strong system carrying a weak one, and only the second is a problem to chase. A score at the 1.25 floor is often a system enrolled in the call with little or nothing answered, since an unanswered question counts as a 1, rather than one assessed as failing."
        />
        <KpiTile
          label="Not started"
          value={
            completion.systemsInCall > 0
              ? `${notStarted}/${completion.systemsInCall}`
              : '—'
          }
          // A carried-forward questionnaire nobody has confirmed counts as not
          // started, matching the warning chip the systems table gives it.
          hint={
            notStarted > 0
              ? [
                  completion.awaitingConfirmation > 0
                    ? `${completion.awaitingConfirmation} awaiting confirmation`
                    : 'no progress this cycle',
                  deadlineNote,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : `all ${completion.systemsInCall} underway`
          }
          tone={
            notStarted === 0
              ? 'good'
              : daysRemaining !== null && daysRemaining <= DEADLINE_URGENT_DAYS
                ? 'danger'
                : 'warning'
          }
          jumpToId={notStartedJump}
          onJump={onJump}
          info={`Systems in the data call with nothing confirmed this cycle, out of the ${completion.systemsInCall} the call expects answers from. Answers carried forward from last cycle do not count as progress until someone confirms them, so a system with a full questionnaire can still appear here.${notStartedJump ? ` ${jumpNote ?? 'Opens the list of systems to chase.'}` : ''}`}
        />
        <KpiTile
          label="High impact at risk"
          value={risk.highImpact > 0 ? `${atRisk}/${risk.highImpact}` : '—'}
          hint={
            risk.highImpact === 0
              ? 'none flagged HVA or High FIPS'
              : atRisk > 0
                ? 'HVA or High FIPS below Advanced'
                : 'all at Advanced or above'
          }
          tone={
            atRisk > 0 ? 'danger' : risk.highImpact > 0 ? 'good' : 'neutral'
          }
          jumpToId={atRisk > 0 ? jumpTargets.risk : undefined}
          onJump={onJump}
          info={`Systems where a weakness costs the most: flagged an HVA or carrying a High FIPS impact level, and scoring below Advanced. ${impactInfo}`}
        />
        {/* Counted by answer, so it reads the same open or closed; systems
            awaiting confirmation are named on Not started (ztmf-misc#492). */}
        <KpiTile
          label="Completion"
          value={formatCompletionPct(completion)}
          hint={
            completion.questionsExpected > 0
              ? `${fmt(completion.questionsDone)} of ${fmt(completion.questionsExpected)} ${doneWord}`
              : 'no systems in the call'
          }
          // Not started already carries the deadline urgency on an open call.
          tone={
            completion.questionsExpected === 0
              ? 'neutral'
              : completion.questionsDone >= completion.questionsExpected
                ? 'good'
                : completion.openCall
                  ? 'neutral'
                  : 'warning'
          }
          info={`Share of expected answers in ${scopeNoun} that were ${doneWord}, counted by answer rather than by system. Updated means saved or confirmed this data call. From FY26 on, a carried-forward answer counts only once someone confirms it; earlier closed calls count every answer on file. Shown to two decimals and never rounded up to 100%, so a handful of missing answers stays visible. Of ${fmt(completion.questionsExpected)} expected: ${breakdown}.`}
        />
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            md: 'repeat(4, minmax(0, 1fr))',
          },
        }}
      >
        <KpiTile
          label="Unscored"
          value={`${unscored}/${summary.systemCount}`}
          // A system with no score row was never enrolled - a gap in coverage,
          // not a bad result, so it is amber rather than red.
          hint={unscored > 0 ? 'no score in this call' : 'every system scored'}
          tone={unscored > 0 ? 'warning' : 'good'}
          info="Systems with no score row in this data call - they were never enrolled in it. That is a different state from being assessed and scoring badly: a system sitting at the 1.25 floor was enrolled and may have been left unanswered, and it counts as scored."
        />
        <KpiTile
          label="Declining scores"
          value={delta.n > 0 ? declined : '—'}
          hint={
            delta.n === 0
              ? priorLabel
                ? `none scored in both · vs ${priorLabel}`
                : 'no prior call to compare'
              : declined > 0
                ? `of ${delta.n} scored in both${priorLabel ? ` · vs ${priorLabel}` : ''}`
                : `none of ${delta.n} lost ground`
          }
          tone={declined > 0 ? 'danger' : delta.n > 0 ? 'good' : 'neutral'}
          info={
            delta.n === 0
              ? 'Systems scoring lower than they did in the previous data call. There is no earlier call with systems in common, so there is nothing to compare against yet.'
              : `Systems scoring lower than they did in ${priorLabel ?? 'the previous data call'}, counted over the ${delta.n} scored in both calls. Systems scored in only one of the two are excluded, so a changed system mix cannot register as a decline. Worth reading beside the overall change: the average can hold steady while individual systems move in both directions.`
          }
        />
        <KpiTile
          label="Systems"
          value={summary.systemCount.toLocaleString('en-US')}
          hint={[
            `${fmt(completion.systemsInCall)} in this call`,
            completion.systemsUnconfirmed > 0
              ? `${fmt(completion.systemsUnconfirmed)} unconfirmed`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          info={`Active systems in ${scopeNoun}. Decommissioned systems are excluded from every figure here, whatever the Show decommissioned toggle is set to elsewhere in the app.${completion.systemsUnconfirmed > 0 ? ` Unconfirmed counts systems on a closed FY26+ call with every question answered but some carried-forward answers never confirmed.` : ''}`}
        />
        <KpiTile
          label="At Advanced or better"
          value={
            summary.scoredCount > 0
              ? `${summary.optimalAdvancedCount}/${summary.scoredCount}`
              : '—'
          }
          hint={
            summary.scoredCount > 0
              ? `${Math.round((summary.optimalAdvancedCount / summary.scoredCount) * 100)}% of scored systems`
              : 'nothing scored yet'
          }
          valueColor={
            summary.optimalAdvancedCount > 0 ? colors.up : colors.neutral500
          }
          info={`Scored systems holding Optimal or Advanced. Measured over the systems with a score, not over every system - a system that was never enrolled has no tier to hold, and counting it as a miss would understate the share.`}
        />
      </Box>
    </Box>
  )
}

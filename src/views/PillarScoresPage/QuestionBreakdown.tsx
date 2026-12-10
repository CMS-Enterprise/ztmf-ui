import { Fragment, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import { isAxiosError } from 'axios'
import Typography from '@mui/material/Typography'
import { colors } from '@/theme/tokens'
import type { ScoreTier } from '@/types'
import Card from '@/components/ui/Card'
import ScoreCell from './components/ScoreCell'
import FilterAutocomplete from './components/FilterAutocomplete'
import BreakdownHeadCell from './components/BreakdownHeadCell'
import { breakdownCellSx } from './components/breakdownCellSx'
import { useQuestionBreakdown } from './useQuestionBreakdown'
import {
  exportSystemControls,
  hasDecoderRing,
  useSystemControls,
} from '@/utils/functionControls'
import { isAuthHandled, notify } from '@/utils/notify'
import { ERROR_MESSAGES } from '@/constants'
import type { SystemControls } from '@/types'
import {
  maturityTargetFor,
  type SystemControlProfile,
} from '@/views/QuestionnairePage/fipsBaseline'
import {
  ControlChips,
  DecoderRingSource,
} from '@/views/QuestionnairePage/components/DecoderRingControls'
import {
  neededControls,
  nextLevelControls,
} from '@/views/QuestionnairePage/components/decoderRingLogic'

/** Tier filter options in display order. */
const TIER_OPTIONS: ScoreTier[] = [
  'Optimal',
  'Advanced',
  'Initial',
  'Traditional',
  'Not Assessed',
]

/** Props for {@link QuestionBreakdown}. */
export type QuestionBreakdownProps = {
  /** System the breakdown is scoped to. */
  fismasystemid: number
  /** Datacall the per-question scores are pulled from. */
  datacallid: number
  /** The system's FIPS level and HVA flag, for its Decoder Ring controls; null if unknown. */
  systemProfile?: SystemControlProfile | null
}

/**
 * Per-question table on the Pillar Scores page. Pulls its data through the
 * {@link useQuestionBreakdown} hook (which joins /fismasystems/{id}/questions
 * with /scores?...&include=functionoption) and lets users narrow the rows
 * by pillar and tier. Renders an empty state when the current filter
 * combination has no matches, and a "Loading..." subtitle while the fetch
 * is in-flight.
 *
 * No data fetching lives in this component directly - this is the structural
 * fix for the earlier stateful-nested-fetcher smell flagged in code review.
 * @param {QuestionBreakdownProps} props - Component props.
 * @returns {JSX.Element} The breakdown card.
 */
export default function QuestionBreakdown({
  fismasystemid,
  datacallid,
  systemProfile = null,
}: QuestionBreakdownProps) {
  const { rows, loading, pillarOptions } = useQuestionBreakdown(
    fismasystemid,
    datacallid
  )
  const functionIds = useMemo(() => rows.map((r) => r.functionid), [rows])
  const { data: controls } = useSystemControls(fismasystemid, functionIds)
  // No column at all unless the API can read Decoder Ring (or serves its last copy).
  const showControls = hasDecoderRing(controls)
  const anyControls =
    showControls &&
    Object.values(controls.functions).some((fc) => fc.controls.length > 0)
  const [openFunction, setOpenFunction] = useState<number>()
  const [pillarFilter, setPillarFilter] = useState<string | null>(null)
  const [tierFilter, setTierFilter] = useState<ScoreTier | null>(null)

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (pillarFilter && r.pillar !== pillarFilter) return false
      if (tierFilter && r.tier !== tierFilter) return false
      return true
    })
  }, [rows, pillarFilter, tierFilter])

  return (
    <Card sx={{ p: 0, overflow: 'hidden' }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          px: 2.25,
          py: 1.75,
          borderBottom: `1px solid ${colors.neutral200}`,
        }}
      >
        <Box>
          <Typography
            component="h2"
            sx={{ fontSize: 15, fontWeight: 700, color: colors.ink }}
          >
            Question-level breakdown
          </Typography>
          <Typography sx={{ fontSize: 12, color: colors.neutral500 }}>
            {loading
              ? 'Loading...'
              : `${rows.length} ${rows.length === 1 ? 'question' : 'questions'}`}
          </Typography>
          {showControls && (
            <ControlsLegend controls={controls} systemProfile={systemProfile} />
          )}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {/* The export is built from Decoder Ring, so only while it answers. */}
          {controls?.status === 'ok' && anyControls && (
            <ExportControlsButton
              fismasystemid={fismasystemid}
              datacallid={datacallid}
            />
          )}
          <FilterAutocomplete
            options={pillarOptions}
            value={pillarFilter}
            onChange={setPillarFilter}
            placeholder="All pillars"
            ariaLabel="Filter by pillar"
          />
          <FilterAutocomplete
            options={TIER_OPTIONS}
            value={tierFilter}
            onChange={(v) => setTierFilter(v as ScoreTier | null)}
            placeholder="All tiers"
            ariaLabel="Filter by tier"
          />
        </Box>
      </Box>
      {filtered.length === 0 && !loading ? (
        <Box sx={{ p: 4, textAlign: 'center' }}>
          <Typography sx={{ fontSize: 13, color: colors.neutral500 }}>
            No questions match the current filters.
          </Typography>
        </Box>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <BreakdownHeadCell sx={{ width: 220 }}>
                Pillar · Function
              </BreakdownHeadCell>
              <BreakdownHeadCell>Question</BreakdownHeadCell>
              {showControls && (
                <BreakdownHeadCell sx={{ width: 250 }}>
                  Related controls
                </BreakdownHeadCell>
              )}
              <BreakdownHeadCell align="right" sx={{ width: 200 }}>
                Score
              </BreakdownHeadCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.map((r) => {
              const fc = controls?.functions[String(r.functionid)]
              const open = openFunction === r.functionid
              // No option score means no answer to move up from, as in the export.
              const next =
                fc && r.answered
                  ? nextLevelControls(fc.controls, systemProfile, r.rawScore)
                  : new Set<string>()
              return (
                <Fragment key={r.scoreid}>
                  <TableRow>
                    <TableCell sx={breakdownCellSx}>
                      <Typography
                        sx={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: colors.ink,
                        }}
                      >
                        {r.pillar}
                      </Typography>
                      {r.functionName && (
                        <Typography
                          sx={{ fontSize: 12, color: colors.neutral500 }}
                        >
                          {r.functionName}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={breakdownCellSx}>
                      <Typography sx={{ fontSize: 13, color: colors.ink }}>
                        {r.question}
                      </Typography>
                    </TableCell>
                    {showControls && (
                      <TableCell sx={breakdownCellSx}>
                        {fc && fc.controls.length > 0 ? (
                          <ControlsToggle
                            count={
                              neededControls(fc.controls, systemProfile).length
                            }
                            nextCount={next.size}
                            open={open}
                            controlsId={`controls-${r.functionid}`}
                            onClick={() =>
                              setOpenFunction(open ? undefined : r.functionid)
                            }
                          />
                        ) : (
                          <Typography
                            sx={{ fontSize: 12, color: colors.neutral500 }}
                          >
                            {fc?.notInCatalog
                              ? 'Not in this catalog'
                              : 'None mapped'}
                          </Typography>
                        )}
                      </TableCell>
                    )}
                    <TableCell align="right" sx={breakdownCellSx}>
                      <ScoreCell score={r.displayScore} tier={r.tier} />
                    </TableCell>
                  </TableRow>
                  {showControls && open && fc && fc.controls.length > 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        id={`controls-${r.functionid}`}
                        sx={{ ...breakdownCellSx, bgcolor: colors.surfaceAlt }}
                      >
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 1,
                          }}
                        >
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <ControlChips
                              idPrefix={`controls-${r.functionid}`}
                              controls={fc.controls}
                              systemProfile={systemProfile}
                              nextLevel={next}
                            />
                          </Box>
                          {controls?.status === 'ok' && (
                            <ExportControlsButton
                              fismasystemid={fismasystemid}
                              datacallid={datacallid}
                              functionid={r.functionid}
                            />
                          )}
                        </Box>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}

const TARGET_LABEL: Record<number, string> = {
  2: 'Initial',
  3: 'Advanced',
  4: 'Optimal',
}

/**
 * Downloads every question's controls, with the next-level ones filled, or one
 * question's given its function. All questions, whatever the filters: the
 * workbook has filters of its own.
 */
function ExportControlsButton({
  fismasystemid,
  datacallid,
  functionid,
}: {
  fismasystemid: number
  datacallid: number
  functionid?: number
}) {
  const [exporting, setExporting] = useState(false)
  const label =
    functionid === undefined
      ? 'Export controls (.xlsx)'
      : "Export this question's controls (.xlsx)"
  const handleExport = async () => {
    setExporting(true)
    try {
      await exportSystemControls(fismasystemid, datacallid, functionid)
    } catch (error) {
      if (!isAuthHandled(error)) {
        const status = isAxiosError(error) ? error.response?.status : undefined
        notify(
          status === 503
            ? "Decoder Ring isn't responding, so the controls can't be exported. Try again shortly."
            : status === 429
              ? 'Exports are busy right now. Try again in a few seconds.'
              : status === 404
                ? 'There are no controls to export.'
                : ERROR_MESSAGES.tryAgain,
          'warning',
          { autoHideDuration: 4000 }
        )
      }
    } finally {
      setExporting(false)
    }
  }
  return (
    <Tooltip title={label} placement="top" arrow>
      <span>
        <IconButton
          size="small"
          aria-label={`${label}, with the next level highlighted`}
          onClick={handleExport}
          disabled={exporting}
          sx={{
            color: colors.neutral500,
            '&:hover, &:focus-visible': { color: colors.primary },
          }}
        >
          {exporting ? (
            <CircularProgress size={18} aria-label="Exporting" />
          ) : (
            <FileDownloadOutlinedIcon sx={{ fontSize: 20 }} />
          )}
        </IconButton>
      </span>
    </Tooltip>
  )
}

/** The column's catalog and what a filled chip means, under the card title. */
function ControlsLegend({
  controls,
  systemProfile,
}: {
  controls: SystemControls
  systemProfile: SystemControlProfile | null
}) {
  return (
    <Box sx={{ mt: 0.5 }}>
      {controls.catalogLabel && (
        <DecoderRingSource catalogLabel={controls.catalogLabel} />
      )}
      {controls.status === 'stale' && (
        <Typography sx={{ fontSize: 12, color: colors.neutral500 }}>
          {"Decoder Ring isn't responding; showing the last copy."}
        </Typography>
      )}
      {systemProfile && (
        <Typography sx={{ fontSize: 12, color: colors.primary }}>
          {`Filled: controls tagged for a maturity between the answer and this system's FIPS ${systemProfile.level}${systemProfile.hva === true ? ' HVA' : ''} target (${TARGET_LABEL[maturityTargetFor(systemProfile)]}).`}
        </Typography>
      )}
    </Box>
  )
}

/** A row's control count, and how many are for the next level, opening its chips. */
function ControlsToggle({
  count,
  nextCount,
  open,
  controlsId,
  onClick,
}: {
  count: number
  nextCount: number
  open: boolean
  controlsId: string
  onClick: () => void
}) {
  return (
    <Button
      size="small"
      aria-expanded={open}
      aria-controls={open ? controlsId : undefined}
      onClick={onClick}
      sx={{
        textTransform: 'none',
        px: 1,
        py: 0.25,
        minWidth: 0,
        borderRadius: '999px',
        bgcolor: colors.primary50,
        color: colors.ink900,
        fontSize: 12,
        fontWeight: 600,
        gap: 0.75,
        whiteSpace: 'nowrap',
      }}
    >
      {`${count} ${count === 1 ? 'control' : 'controls'}`}
      {nextCount > 0 && (
        <Box
          component="span"
          sx={{
            bgcolor: colors.primary,
            color: colors.white,
            borderRadius: '999px',
            px: 0.75,
            fontSize: 11,
          }}
        >
          {`${nextCount} for next level`}
        </Box>
      )}
    </Button>
  )
}

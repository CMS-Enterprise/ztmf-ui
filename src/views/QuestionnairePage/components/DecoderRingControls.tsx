import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { isAxiosError } from 'axios'
import { colors, fonts } from '@/theme/tokens'
import Card from '@/components/ui/Card'
import {
  exportSystemControls,
  hasDecoderRing,
  useSystemControls,
} from '@/utils/functionControls'
import { isAuthHandled, notify } from '@/utils/notify'
import { ERROR_MESSAGES } from '@/constants'
import type { QuestionControl, QuestionControls, SystemControls } from '@/types'
import { requirementFor, type SystemControlProfile } from '../fipsBaseline'
import {
  controlsStatusNote,
  decoderRingAbout,
  EXPORT_HINT,
  exportUrls,
  isNistCatalog,
  neededControls,
  PRIVACY,
  SUPPLEMENTAL,
  titleCase,
} from './decoderRingLogic'

// A chip is a few characters wide, so far more fit than a list of rows.
const COLLAPSED_COUNT = 16

/**
 * The decoder ring controls mapped to the current question, as
 * a card of chips in the Questionnaire right rail: a chip per control, and the
 * picked control's details below them. Renders nothing when the API has no
 * decoder ring configured.
 * @param {object} props - Component props.
 * @param {number | undefined} props.functionId - The function (question edition) being viewed.
 * @param {readonly number[]} props.functionIds - Every function in the
 * questionnaire, read in one request so moving between questions needs none.
 * @param {number} props.fismaSystemId - The system answering; its OpDiv picks
 * the catalog (CMS ARS or NIST SP 800-53).
 * @param {number} props.datacallId - The data call being answered, for ZTMF's
 * export on NIST systems, which have no Decoder Ring links.
 * @returns {JSX.Element | null} The controls section.
 */
export default function DecoderRingControls({
  functionId,
  functionIds,
  fismaSystemId,
  datacallId,
}: {
  functionId: number | undefined
  functionIds: readonly number[]
  fismaSystemId?: number
  datacallId?: number
}) {
  const { data: system } = useSystemControls(fismaSystemId, functionIds)
  // The API resolves the level, so every page marks the same controls.
  const systemProfile = system?.profile ?? null
  // Per question: moving to the next one hides the not-required controls again.
  const [showAllFor, setShowAllFor] = useState<number>()

  // Nothing at all unless the API can read Decoder Ring (or serves its last copy).
  if (functionId === undefined || !hasDecoderRing(system)) return null

  const fc = system.functions[String(functionId)]
  const data: QuestionControls = {
    status: system.status,
    catalogKey: system.catalogKey,
    catalogLabel: system.catalogLabel,
    publicUrl: system.publicUrl,
    notInCatalog: fc?.notInCatalog,
    controls: fc?.controls ?? [],
  }
  const status = controlsStatusNote(data)
  const ztmfExport =
    isNistCatalog(data.catalogKey) && fismaSystemId && datacallId
      ? {
          fismasystemid: fismaSystemId,
          datacallid: datacallId,
          functionid: functionId,
        }
      : undefined
  const showAll = showAllFor === functionId
  const listed =
    status === null
      ? showAll
        ? data.controls
        : neededControls(data.controls, systemProfile)
      : []
  return (
    <Card
      sx={{ p: 2 }}
      id="related-controls"
      role="region"
      aria-labelledby="related-controls-title"
    >
      <Box sx={{ mb: 1 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Typography
            component="h2"
            id="related-controls-title"
            sx={{ fontSize: 13, fontWeight: 700, color: colors.ink }}
          >
            Related controls
          </Typography>
          {/* Stale means Decoder Ring isn't answering, so its export wouldn't either. */}
          {data.status === 'ok' &&
            listed.length > 0 &&
            (data.publicUrl ? (
              <ExportMenu
                exportUrls={exportUrls(data.publicUrl, listed)}
                count={listed.length}
              />
            ) : (
              ztmfExport && (
                <ExportControlsButton
                  {...ztmfExport}
                  neededOnly={!showAll}
                  fullText
                  compact
                />
              )
            ))}
        </Box>
        {data.catalogLabel && (
          <DecoderRingSource
            catalogLabel={data.catalogLabel}
            exportHint={
              !!ztmfExport &&
              data.status === 'ok' &&
              listed.length > 0 &&
              !data.publicUrl
            }
          />
        )}
        <SystemLine systemProfile={systemProfile} />
      </Box>
      {status !== null ? (
        <Note>{status}</Note>
      ) : (
        <>
          {data.status === 'stale' && (
            <Note>
              {"Decoder Ring isn't responding; showing the last copy."}
            </Note>
          )}
          {/* Keyed, so moving to the next question resets what was opened. */}
          <ControlChips
            key={functionId}
            idPrefix="related-controls"
            controls={data.controls}
            systemProfile={systemProfile}
            showAll={showAll}
            onShowAllChange={(all) =>
              setShowAllFor(all ? functionId : undefined)
            }
          />
        </>
      )}
    </Card>
  )
}

/**
 * A question's controls as chips: the ones the system needs, the rest behind a
 * toggle, and the picked control's details. Shared by the questionnaire's card
 * and the Pillar Scores breakdown.
 * @param {object} props - Component props.
 * @param {string} props.idPrefix - Prefixes the element ids, unique on the page.
 * @param {QuestionControl[]} props.controls - The question's controls.
 * @param {SystemControlProfile | null} props.systemProfile - The system's FIPS
 * level and HVA flag; controls it does not need are set aside. Null when unknown.
 * @param {ReadonlySet<string>} props.nextLevel - Control numbers tagged for a
 * maturity the system has yet to reach on this question; shown filled.
 * @param {boolean} props.showAll - Whether the controls the system does not
 * need are listed too; held by the caller when it acts on the same list.
 * @param {Function} props.onShowAllChange - Called with the toggle's new value.
 * @returns {JSX.Element} The chips and the picked control's details.
 */
export function ControlChips({
  idPrefix,
  controls,
  systemProfile,
  nextLevel,
  showAll: heldShowAll,
  onShowAllChange,
}: {
  idPrefix: string
  controls: QuestionControl[]
  systemProfile: SystemControlProfile | null
  nextLevel?: ReadonlySet<string>
  showAll?: boolean
  onShowAllChange?: (showAll: boolean) => void
}) {
  const [picked, setPicked] = useState<string>()
  const [expanded, setExpanded] = useState(false)
  const [ownShowAll, setOwnShowAll] = useState(false)
  const showAll = heldShowAll ?? ownShowAll
  const setShowAll = onShowAllChange ?? setOwnShowAll
  const detailId = `${idPrefix}-detail`

  const needed = neededControls(controls, systemProfile)
  const hiddenCount = controls.length - needed.length
  const listed = showAll ? controls : needed
  const shown = expanded ? listed : listed.slice(0, COLLAPSED_COUNT)
  // Only a chip on screen keeps its details open.
  const selected = shown.find((c) => c.controlNumber === picked)
  return (
    <>
      {needed.length === 0 && !showAll && (
        <Note>None of the mapped controls are required for this system.</Note>
      )}
      <Box
        component="ul"
        sx={{
          listStyle: 'none',
          p: 0,
          m: 0,
          display: 'flex',
          // A global list style stacks lists in a column; chips run in a row.
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 0.75,
        }}
      >
        {shown.map((c) => (
          <li key={c.controlNumber}>
            <ControlChip
              control={c}
              detailId={detailId}
              required={
                systemProfile === null ||
                requirementFor(c.baselines, systemProfile) !== 'not-required'
              }
              nextLevel={nextLevel?.has(c.controlNumber) ?? false}
              selected={selected?.controlNumber === c.controlNumber}
              onClick={() =>
                setPicked(
                  selected?.controlNumber === c.controlNumber
                    ? undefined
                    : c.controlNumber
                )
              }
            />
          </li>
        ))}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
        {listed.length > COLLAPSED_COUNT && (
          <Button
            size="small"
            aria-expanded={expanded}
            onClick={() => setExpanded((e) => !e)}
            sx={{ px: 0, textTransform: 'none' }}
          >
            {expanded
              ? 'Show fewer'
              : `Show ${listed.length - COLLAPSED_COUNT} more`}
          </Button>
        )}
        {hiddenCount > 0 && (
          <Button
            id={`${idPrefix}-not-required`}
            size="small"
            aria-expanded={showAll}
            onClick={() => setShowAll(!showAll)}
            sx={{ px: 0, textTransform: 'none' }}
          >
            {showAll
              ? 'Hide controls not required for this system'
              : `Show ${hiddenCount} not required for this system`}
          </Button>
        )}
      </Box>
      {selected && (
        <Box
          id={detailId}
          sx={{
            mt: 1,
            p: 1.5,
            border: `1px solid ${colors.neutral200}`,
            borderRadius: '8px',
            bgcolor: colors.surfaceAlt,
          }}
        >
          <ControlDetail
            control={selected}
            systemProfile={systemProfile}
            nextLevel={nextLevel?.has(selected.controlNumber) ?? false}
          />
        </Box>
      )}
    </>
  )
}

function ControlChip({
  control: c,
  detailId,
  required,
  nextLevel,
  selected,
  onClick,
}: {
  control: QuestionControl
  detailId: string
  required: boolean
  nextLevel: boolean
  selected: boolean
  onClick: () => void
}) {
  const key = c.designation === 'KEY'
  return (
    <Box
      component="button"
      type="button"
      aria-expanded={selected}
      aria-controls={selected ? detailId : undefined}
      aria-label={`${c.controlNumber} ${c.title}${nextLevel ? ', for a level this system has yet to reach' : ''}${required ? '' : ', not required for this system'}`}
      title={c.title}
      onClick={onClick}
      sx={{
        fontFamily: fonts.mono,
        fontSize: 12,
        lineHeight: 1.4,
        px: 1,
        py: 0.25,
        borderRadius: '999px',
        cursor: 'pointer',
        border: '1px solid',
        borderStyle: required ? 'solid' : 'dashed',
        // Next-level chips are filled: gold already means "above baseline"
        // on the questionnaire, and every other hue marks a tier.
        borderColor: !required
          ? colors.border
          : nextLevel
            ? colors.primary
            : key
              ? colors.up
              : colors.primary,
        bgcolor: nextLevel
          ? colors.primary
          : selected
            ? colors.primary50
            : required
              ? colors.white
              : 'transparent',
        color: !required
          ? colors.neutral500
          : nextLevel
            ? colors.white
            : key
              ? colors.up
              : colors.ink900,
        boxShadow: selected
          ? `0 0 0 2px ${colors.white}, 0 0 0 4px ${colors.primary}`
          : 'none',
        '&:focus-visible': {
          outline: `2px solid ${colors.primary}`,
          outlineOffset: 2,
        },
      }}
    >
      {c.controlNumber}
    </Box>
  )
}

/**
 * Decoder Ring's export of the listed controls, behind one quiet icon: the file
 * itself, or its export page to choose the format and what goes in.
 */
function ExportMenu({
  exportUrls: { file, page },
  count,
}: {
  exportUrls: { file: string; page: string }
  count: number
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const close = () => setAnchor(null)
  const open = anchor !== null
  // The items are links, which the design system rings on any focus: ring them
  // as the chips are, and only for the keyboard.
  const itemSx = {
    fontSize: 13,
    '&:focus:not(:focus-visible)': { outline: 'none' },
    '&.Mui-focusVisible, &:focus-visible': {
      outline: `2px solid ${colors.primary}`,
      outlineOffset: -2,
    },
  }
  return (
    <>
      <Tooltip title="Export controls" placement="top" arrow>
        <IconButton
          id="related-controls-export"
          size="small"
          aria-label="Export controls"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? 'related-controls-export-menu' : undefined}
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{
            my: -0.5,
            mr: -0.75,
            color: open ? colors.primary : colors.neutral500,
            '&:hover, &:focus-visible': { color: colors.primary },
          }}
        >
          <FileDownloadOutlinedIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </Tooltip>
      <Menu
        id="related-controls-export-menu"
        anchorEl={anchor}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ 'aria-labelledby': 'related-controls-export' }}
      >
        <MenuItem
          component="a"
          href={file}
          target="_blank"
          rel="noopener noreferrer"
          onClick={close}
          sx={itemSx}
        >
          {`Download ${count} ${count === 1 ? 'control' : 'controls'} (.xlsx)`}
        </MenuItem>
        <MenuItem
          component="a"
          href={page}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="More options in Decoder Ring (opens in a new tab)"
          onClick={close}
          sx={{ ...itemSx, gap: 0.75 }}
        >
          More options in Decoder Ring
          <OpenInNewIcon sx={{ fontSize: 14, color: colors.neutral500 }} />
        </MenuItem>
      </Menu>
    </>
  )
}

/** A muted line of supporting text. */
function Note({ children }: { children: string }) {
  return (
    <Typography
      sx={{ fontSize: 12, color: colors.neutral500, lineHeight: 1.5 }}
    >
      {children}
    </Typography>
  )
}

/** The catalog line, with what Decoder Ring is a focus or hover away. */
export function DecoderRingSource({
  catalogLabel,
  exportHint = false,
  each = false,
}: {
  catalogLabel: string
  /** Points to the export for the full text; only where that button shows. */
  exportHint?: boolean
  /** Describes the controls of several questions, as Pillar Scores lists them. */
  each?: boolean
}) {
  // The icon runs on with the text, so it wraps with it rather than holding the
  // card's right edge.
  return (
    <Typography sx={{ fontSize: 12, color: colors.neutral500 }}>
      {`${catalogLabel}, from Decoder Ring`}
      <Tooltip
        title={
          exportHint
            ? `${decoderRingAbout(each)} ${EXPORT_HINT}`
            : decoderRingAbout(each)
        }
        placement="top"
        arrow
        describeChild
      >
        <IconButton
          size="small"
          aria-label="About Decoder Ring"
          sx={{
            p: 0.25,
            ml: 0.25,
            color: colors.neutral500,
            verticalAlign: 'middle',
          }}
        >
          <InfoOutlinedIcon sx={{ fontSize: 15 }} />
        </IconButton>
      </Tooltip>
    </Typography>
  )
}

/** The system's FIPS level and HVA flag, when both are known. */
function SystemLine({
  systemProfile,
}: {
  systemProfile: NonNullable<SystemControls['profile']> | null
}) {
  if (!systemProfile) return null
  return (
    <Typography sx={{ fontSize: 12, color: colors.neutral500 }}>
      {`This system is FIPS ${systemProfile.level}${systemProfile.hva ? ' and an HVA' : ''}${systemProfile.source === 'insights' ? ' (from Insights)' : ''}`}
    </Typography>
  )
}

/** One control: its number and link, title, and what decides who needs it. */
function ControlDetail({
  control: c,
  systemProfile,
  nextLevel = false,
}: {
  control: QuestionControl
  systemProfile: SystemControlProfile | null
  nextLevel?: boolean
}) {
  const requiredBy = c.baselines.filter(
    (b) => b !== SUPPLEMENTAL && b !== PRIVACY
  )
  const requirement = systemProfile
    ? requirementFor(c.baselines, systemProfile)
    : null
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
        <Typography
          sx={{ fontFamily: fonts.mono, fontSize: 12, color: colors.ink }}
        >
          {c.controlNumber}
        </Typography>
        {c.href && (
          <Link
            href={c.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`View ${c.controlNumber} in Decoder Ring (opens in a new tab)`}
            sx={{
              display: 'inline-flex',
              color: colors.primary,
              '&:visited': { color: colors.primary },
            }}
          >
            <OpenInNewIcon sx={{ fontSize: 14 }} />
          </Link>
        )}
      </Box>
      <Typography sx={{ fontSize: 12, color: colors.neutral700 }}>
        {c.title}
      </Typography>
      {nextLevel && (
        <Typography
          sx={{ fontSize: 11, fontWeight: 600, color: colors.primary }}
        >
          Tagged for a maturity this system has yet to reach here
        </Typography>
      )}
      {c.designation && (
        <Typography
          sx={{ fontSize: 11, fontWeight: 600, color: colors.neutral700 }}
        >
          {`CISA: ${titleCase(c.designation)} control${c.ifApplicable ? ', if applicable' : ''}`}
        </Typography>
      )}
      {c.maturities.length > 0 && (
        <Typography sx={{ fontSize: 11, color: colors.neutral500 }}>
          {`Supports ${c.maturities.map(titleCase).join(', ')} maturity`}
        </Typography>
      )}
      {requiredBy.length > 0 && (
        <Typography sx={{ fontSize: 11, color: colors.neutral500 }}>
          {`Required for ${requiredBy.join(', ')} systems`}
        </Typography>
      )}
      {c.baselines.includes(PRIVACY) && (
        <Typography sx={{ fontSize: 11, color: colors.neutral500 }}>
          Privacy: required when the system processes PII
        </Typography>
      )}
      {c.baselines.includes(SUPPLEMENTAL) && (
        <Typography sx={{ fontSize: 11, color: colors.neutral500 }}>
          Supplemental: optional, for tailoring
        </Typography>
      )}
      {requirement === 'unknown' &&
        systemProfile?.hva === null &&
        c.baselines.includes('HVA') && (
          <Typography sx={{ fontSize: 11, color: colors.neutral500 }}>
            Required if the system is an HVA
          </Typography>
        )}
      {requirement === 'not-required' && (
        <Typography
          sx={{ fontSize: 11, fontWeight: 600, color: colors.neutral700 }}
        >
          Not required for this system
        </Typography>
      )}
    </>
  )
}

/** What ZTMF exports: a system's controls for a data call, or one question's. */
export type ControlsExportTarget = {
  fismasystemid: number
  datacallid: number
  functionid?: number
  /** Leaves out the controls the system doesn't need, as the card lists them. */
  neededOnly?: boolean
}

/** Downloads ZTMF's controls export, telling the user why when it can't. */
function useControlsExport({
  fismasystemid,
  datacallid,
  functionid,
  neededOnly,
}: ControlsExportTarget) {
  const [exporting, setExporting] = useState(false)
  const run = async () => {
    setExporting(true)
    try {
      await exportSystemControls(
        fismasystemid,
        datacallid,
        functionid,
        neededOnly
      )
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
  return { exporting, run }
}

/**
 * Downloads every question's controls, with the next-level ones filled, or one
 * question's given its function. All questions, whatever the filters: the
 * workbook has filters of its own.
 */
export function ExportControlsButton({
  fullText = false,
  compact = false,
  ...target
}: ControlsExportTarget & {
  /** On NIST systems, which have no Decoder Ring links: says the file carries the controls' text. */
  fullText?: boolean
  /** Sized like the questionnaire card's Decoder Ring menu, so the header keeps its height. */
  compact?: boolean
}) {
  const { exporting, run } = useControlsExport(target)
  const what =
    target.functionid === undefined ? 'controls' : "this question's controls"
  const label = `Export ${what}${fullText ? ' with their full text' : ''} (.xlsx)`
  return (
    <Tooltip title={label} placement="top" arrow>
      <span>
        <IconButton
          size="small"
          aria-label={`${label}, with the next level highlighted`}
          onClick={run}
          disabled={exporting}
          sx={{
            ...(compact && { my: -0.5, mr: -0.75 }),
            color: colors.neutral500,
            '&:hover, &:focus-visible': { color: colors.primary },
          }}
        >
          {exporting ? (
            <CircularProgress size={18} aria-label="Exporting" />
          ) : (
            <FileDownloadOutlinedIcon sx={{ fontSize: compact ? 18 : 20 }} />
          )}
        </IconButton>
      </span>
    </Tooltip>
  )
}

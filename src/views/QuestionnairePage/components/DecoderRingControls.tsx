import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { colors, fonts } from '@/theme/tokens'
import Card from '@/components/ui/Card'
import CONFIG from '@/utils/config'
import { useSystemControls } from '@/utils/functionControls'
import type { QuestionControl, QuestionControls } from '@/types'
import { requirementFor, type SystemControlProfile } from '../fipsBaseline'
import {
  controlsStatusNote,
  DECODER_RING_ABOUT,
  neededControls,
  PRIVACY,
  SUPPLEMENTAL,
  titleCase,
} from './decoderRingLogic'

// A chip is a few characters wide, so far more fit than a list of rows.
const COLLAPSED_COUNT = 16

/**
 * The decoder ring controls mapped to the current question (ztmf-misc#446), as
 * a card of chips in the Questionnaire right rail: a chip per control, and the
 * picked control's details below them. Renders nothing when the API has no
 * decoder ring configured.
 * @param {object} props - Component props.
 * @param {number | undefined} props.functionId - The function (question edition) being viewed.
 * @param {readonly number[]} props.functionIds - Every function in the
 * questionnaire, read in one request so moving between questions needs none.
 * @param {number} props.fismaSystemId - The system answering; its OpDiv picks
 * the catalog (CMS ARS or NIST SP 800-53).
 * @param {SystemControlProfile | null} props.systemProfile - The system's FIPS
 * level and HVA flag; controls it does not need are marked. Null when unknown.
 * @returns {JSX.Element | null} The controls section.
 */
export default function DecoderRingControls({
  functionId,
  functionIds,
  fismaSystemId,
  systemProfile = null,
}: {
  functionId: number | undefined
  functionIds: readonly number[]
  fismaSystemId?: number
  systemProfile?: SystemControlProfile | null
}) {
  const { data: system, isPending } = useSystemControls(
    fismaSystemId,
    functionIds
  )

  if (functionId === undefined || isPending || system?.status === 'disabled')
    return null

  const fc = system?.functions[String(functionId)]
  const data: QuestionControls | undefined = system && {
    status: system.status,
    catalogKey: system.catalogKey,
    catalogLabel: system.catalogLabel,
    notInCatalog: fc?.notInCatalog,
    controls: fc?.controls ?? [],
  }
  const status = controlsStatusNote(data)
  return (
    <Card
      sx={{ p: 2 }}
      id="related-controls"
      role="region"
      aria-labelledby="related-controls-title"
    >
      <Box sx={{ mb: 1 }}>
        <Typography
          component="h2"
          id="related-controls-title"
          sx={{ fontSize: 13, fontWeight: 700, color: colors.ink }}
        >
          Related controls
        </Typography>
        {data?.catalogLabel && (
          <DecoderRingSource catalogLabel={data.catalogLabel} />
        )}
        <SystemLine systemProfile={systemProfile} />
      </Box>
      {status !== null ? (
        <Note>{status}</Note>
      ) : (
        <>
          {data!.status === 'stale' && (
            <Note>
              {"Decoder Ring isn't responding; showing the last copy."}
            </Note>
          )}
          {/* Keyed, so moving to the next question resets what was opened. */}
          <ControlChips
            key={functionId}
            idPrefix="related-controls"
            controls={data!.controls}
            systemProfile={systemProfile}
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
 * maturity the system has yet to reach on this question; shown in gold.
 * @returns {JSX.Element} The chips and the picked control's details.
 */
export function ControlChips({
  idPrefix,
  controls,
  systemProfile,
  nextLevel,
}: {
  idPrefix: string
  controls: QuestionControl[]
  systemProfile: SystemControlProfile | null
  nextLevel?: ReadonlySet<string>
}) {
  const [picked, setPicked] = useState<string>()
  const [expanded, setExpanded] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const detailId = `${idPrefix}-detail`

  const needed = neededControls(controls, systemProfile)
  const hiddenCount = controls.length - needed.length
  const listed = showAll ? controls : needed
  const shown = expanded ? listed : listed.slice(0, COLLAPSED_COUNT)
  const selected = controls.find((c) => c.controlNumber === picked)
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
            onClick={() => setShowAll((s) => !s)}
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
        // on the questionnaire (#764), and every other hue marks a tier.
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
export function DecoderRingSource({ catalogLabel }: { catalogLabel: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
      <Typography sx={{ fontSize: 12, color: colors.neutral500 }}>
        {`${catalogLabel}, from Decoder Ring`}
      </Typography>
      <Tooltip title={DECODER_RING_ABOUT} placement="top" arrow describeChild>
        <IconButton
          size="small"
          aria-label="About Decoder Ring"
          sx={{ p: 0.25, color: colors.neutral500 }}
        >
          <InfoOutlinedIcon sx={{ fontSize: 15 }} />
        </IconButton>
      </Tooltip>
    </Box>
  )
}

/** The system's FIPS level and HVA flag, when both are known. */
function SystemLine({
  systemProfile,
}: {
  systemProfile: SystemControlProfile | null
}) {
  if (!systemProfile) return null
  return (
    <Typography sx={{ fontSize: 12, color: colors.neutral500 }}>
      {`This system is FIPS ${systemProfile.level}${systemProfile.hva ? ' and an HVA' : ''}`}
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
        {CONFIG.DECODER_RING_LINKS_ENABLED && c.href && (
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

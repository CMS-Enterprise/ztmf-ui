import { useMemo } from 'react'
import { buildRadarData } from '../radarData'
import Box from '@mui/material/Box'
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
} from 'recharts'
import { colors } from '@/theme/tokens'
import type { ScoreAggregate } from '@/types'

/** Max axis value, matching the 1-5 user-facing scale. */
const MAX_SCORE = 5

/** Props for {@link TrendRadar}. */
export type TrendRadarProps = {
  /** Current period's pillar scores. */
  latestScore: ScoreAggregate
  /** Previous period's pillar scores, or undefined when no baseline. */
  previousScore?: ScoreAggregate
  /**
   * Whether the parent considers a previous comparison meaningful. When
   * false, the Previous overlay is not rendered. Decoupled from the
   * previousScore prop so the parent (which respects an explicit
   * compare-modal pick) can still hide the overlay even if it has data.
   */
  hasPrevious: boolean
  /** Series label for the current period, e.g. the data-call name. */
  currentLabel?: string
  /** Series label for the previous period, e.g. the data-call name. */
  previousLabel?: string
}

/**
 * Pillar-by-pillar radar chart of the current period vs the previous one.
 * Renders the Previous series as a dashed neutral fill so the Current
 * (solid primary) reads as the dominant signal.
 *
 * Radar data is rebuilt from the parent's chosen previousScore, not a
 * local N-1 lookup, so the chart respects the user's Compare Datacalls
 * modal pick.
 * @param {TrendRadarProps} props - Component props.
 * @returns {JSX.Element} The radar chart.
 */
export default function TrendRadar({
  latestScore,
  previousScore,
  hasPrevious,
  currentLabel,
  previousLabel,
}: TrendRadarProps) {
  // Label the series with the actual data-call names when the parent knows
  // them, so the legend reads "FY24 Q1 vs FY23 Q4" instead of the generic
  // Current/Previous.
  const currentName = currentLabel || 'Current'
  const previousName = previousLabel || 'Previous'
  // Shared with the per-pillar tiles via radarData.ts, so the radar and the
  // tiles can never disagree about a pillar's comparison score.
  const radarData = useMemo(
    () => buildRadarData(latestScore.pillarscores, previousScore),
    [previousScore, latestScore]
  )

  return (
    <Box sx={{ mt: 1 }}>
      <Box
        sx={{ width: '100%', height: 210 }}
        role="img"
        aria-label={
          hasPrevious
            ? 'Radar chart comparing current and previous pillar scores. The same scores appear as text in the pillar grid.'
            : 'Radar chart of current pillar scores. The same scores appear as text in the pillar grid.'
        }
      >
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="72%">
            <PolarGrid stroke={colors.neutral200} />
            <PolarAngleAxis
              dataKey="pillar"
              tick={{ fontSize: 11, fill: colors.neutral500 }}
            />
            <PolarRadiusAxis
              angle={90}
              domain={[0, MAX_SCORE]}
              tick={{ fontSize: 10, fill: colors.neutral400 }}
              tickCount={5}
            />
            <Radar
              name={currentName}
              dataKey="current"
              stroke={colors.primary}
              fill={colors.primary}
              fillOpacity={0.22}
              strokeWidth={2}
            />
            {hasPrevious && (
              <Radar
                name={previousName}
                dataKey="previous"
                stroke={colors.neutral400}
                fill={colors.neutral400}
                fillOpacity={0.14}
                strokeWidth={2}
                strokeDasharray="5 5"
              />
            )}
            <Tooltip
              formatter={(value: number, name: string) => [
                value.toFixed(2),
                name,
              ]}
            />
          </RadarChart>
        </ResponsiveContainer>
      </Box>
      {/* The legend sits under the chart, not inside it: recharts does not
        move the radar up when long data call names wrap the legend onto a
        second line, so the legend landed on the axis labels. Divs with list
        roles, because the CMS stylesheet restyles every ul. */}
      <Box
        role="list"
        sx={{
          mt: 1,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          columnGap: 2,
          rowGap: 0.5,
          fontSize: 12,
        }}
      >
        <LegendItem color={colors.primary} label={currentName} />
        {hasPrevious && (
          <LegendItem color={colors.neutral400} label={previousName} dashed />
        )}
      </Box>
    </Box>
  )
}

/**
 * One legend entry: a swatch in the series color, solid or dashed like the
 * series outline, and its name in body text.
 * @param {object} props - Component props.
 * @param {string} props.color - The series stroke color.
 * @param {string} props.label - The series name.
 * @param {boolean} [props.dashed] - True for the dashed Previous series.
 * @returns {JSX.Element} The legend list item.
 */
function LegendItem({
  color,
  label,
  dashed = false,
}: {
  color: string
  label: string
  dashed?: boolean
}) {
  return (
    <Box
      role="listitem"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        // Only the swatch takes the series color: the Previous gray is too
        // light for text to stay readable.
        color: colors.neutral700,
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 14,
          height: 10,
          flexShrink: 0,
          border: `2px ${dashed ? 'dashed' : 'solid'} ${color}`,
          backgroundColor: dashed ? 'transparent' : color,
          opacity: dashed ? 1 : 0.85,
        }}
      />
      {label}
    </Box>
  )
}

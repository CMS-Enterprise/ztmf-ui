import {
  DataGrid,
  GridColDef,
  GridRenderCellParams,
  GridActionsCellItem,
  GridRowParams,
} from '@mui/x-data-grid'
import useAccessibleGrid from '@/hooks/useAccessibleGrid'
import useHorizontalOverflow from '@/hooks/useHorizontalOverflow'
import { alpha, type Theme } from '@mui/material/styles'
import Tooltip from '@mui/material/Tooltip'
import {
  Alert,
  Box,
  Button,
  InputBase,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  TextField,
  Typography,
  Autocomplete,
} from '@mui/material'
import { useCallback, useEffect, useMemo, useState } from 'react'
import SearchIcon from '@mui/icons-material/Search'
import { useNavigate, Link } from 'react-router-dom'
import { useContextProp } from '../Title/Context'
import { questionnairePath } from '@/views/QuestionnairePage/deepLink'
import VisibilityIcon from '@mui/icons-material/Visibility'
import QuestionAnswerOutlinedIcon from '@mui/icons-material/QuestionAnswerOutlined'
import BarChartIcon from '@mui/icons-material/BarChart'
import { FismaTableProps } from '@/types'
import type { OpDiv, datacall } from '@/types'
import { hasSystemAccess } from '@/utils/userRoles'
import { toCategoryMap } from '@/utils/dataCenterEnvironments'
import { sortDatacallsByDeadline } from '@/utils/sortDatacallsByDeadline'
import { ProgressCell } from './progressColumn'
import { progressSortValue, tracksConfirmations } from './progressHelpers'
import {
  applyDashboardSearch,
  isNotUpdated,
  isOpenCallInView,
} from './dashboardFilters'
import { scoreSortValue } from './scoreHelpers'
import { isSystemSelectable } from './rowSelection'
import { resolveQuestionnaireCall } from './rowCall'
import ScoreDisplay from '@/components/ui/ScoreDisplay'
import { CodeBadge } from '@/components/ui/StatusChip'
import DataGridPaginationFooter from '@/components/ui/DataGridPaginationFooter'
import CompactSwitchLabel from '@/components/ui/CompactSwitchLabel'
import { colors, fonts, radius } from '@/theme/tokens'
import { formatDate } from '@/utils/dates'
import { focusWithinRing } from '@/components/ui/focusRing'

// Short aliases for OpDiv codes longer than the 6-char column budget.
const OPDIV_ALIASES: Record<string, string> = { REBELLION: 'REBEL' }

/**
 * Aliases or caps an OpDiv code to at most 6 characters for the OpDiv column.
 * @param {string} code - The raw OpDiv code.
 * @returns {string} A short code (<= 6 chars).
 */
function formatOpDivCode(code: string): string {
  const aliased = OPDIV_ALIASES[code.toUpperCase()] ?? code
  return aliased.length > 6 ? aliased.slice(0, 6) : aliased
}

/** Page sizes offered in the pagination footer. */
const PAGE_SIZES = [25, 50, 100]

/**
 * Four-column card header for the systems table: title, result count, a
 * two-row filter area, and the clear action.
 */
function TableToolbar({
  count,
  search,
  setSearch,
  opdivs,
  opdivFilter,
  setOpDivFilter,
  envOptions,
  envFilter,
  setEnvFilter,
  notUpdatedOnly,
  setNotUpdatedOnly,
  openCallOnly,
  setOpenCallOnly,
  hasOpenCall,
  openCallInView,
  showDecommissioned,
  setShowDecommissioned,
}: {
  count: number
  search: string
  setSearch: (value: string) => void
  opdivs: OpDiv[]
  opdivFilter: number | 'all'
  setOpDivFilter: (value: number | 'all') => void
  envOptions: string[]
  envFilter: string | 'all'
  setEnvFilter: (value: string | 'all') => void
  notUpdatedOnly: boolean
  setNotUpdatedOnly: (value: boolean) => void
  openCallOnly: boolean
  setOpenCallOnly: (value: boolean) => void
  hasOpenCall: boolean
  openCallInView: boolean
  showDecommissioned: boolean
  setShowDecommissioned: (value: boolean) => void
}) {
  // Why the call-scoped toggles are grayed out, when they are: no call open
  // at all vs an open call outside the selected year. Empty while they apply
  // (an empty title suppresses the Tooltip).
  const callScopeHint = openCallInView
    ? ''
    : hasOpenCall
      ? 'The open data call is not in the selected view'
      : 'No data call is currently open'
  // One-click reset of every facet, the decommissioned toggle, and the typed
  // search term (#566/#573). Show Decommissioned counts as an active filter
  // for the enabled state - it lives in Title context (it gates a refetch)
  // but reads as a filter to the user.
  const hasActiveFilters =
    search.trim() !== '' ||
    envFilter !== 'all' ||
    opdivFilter !== 'all' ||
    notUpdatedOnly ||
    openCallOnly ||
    showDecommissioned
  const handleClearAll = () => {
    setSearch('')
    setEnvFilter('all')
    setOpDivFilter('all')
    setNotUpdatedOnly(false)
    setOpenCallOnly(false)
    setShowDecommissioned(false)
  }
  const compactAutocompleteSx = {
    '& .MuiInputBase-root': {
      height: 30,
      fontSize: 13,
      py: '0 !important',
    },
    '& .MuiAutocomplete-input': { py: '0 !important' },
  }
  return (
    <>
      <Box
        sx={{
          display: 'grid',
          alignItems: 'center',
          gridTemplateAreas: `
            "meta clear"
            "search search"
            "filters filters"
          `,
          gridTemplateColumns: 'minmax(0, 1fr) max-content',
          columnGap: 2,
          rowGap: 1,
          px: 2.25,
          py: 1.5,
          borderBottom: `1px solid ${colors.neutral200}`,
          '@media (min-width: 1100px)': {
            gridTemplateAreas: `
              "meta search clear"
              "meta filters clear"
            `,
            gridTemplateColumns: 'max-content minmax(240px, 1fr) max-content',
          },
        }}
      >
        <Box
          sx={{
            gridArea: 'meta',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            justifyContent: 'center',
            alignSelf: 'stretch',
            gap: 0.25,
            minWidth: 0,
          }}
        >
          <Typography
            sx={{ fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap' }}
          >
            FISMA systems
          </Typography>
          <Typography
            sx={{
              fontSize: 12,
              fontWeight: 500,
              color: colors.neutral500,
              whiteSpace: 'nowrap',
            }}
          >
            {count} {count === 1 ? 'system' : 'systems'}
          </Typography>
        </Box>
        <Box
          sx={{
            gridArea: 'search',
            display: 'flex',
            alignItems: 'center',
            justifySelf: 'end',
            gap: 1,
            px: 1.5,
            height: 30,
            width: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            border: `1px solid ${colors.neutral200}`,
            borderRadius: `${radius.md}px`,
            '@media (min-width: 1100px)': {
              width: '50%',
            },
            ...focusWithinRing,
          }}
        >
          <SearchIcon sx={{ fontSize: 14, color: colors.neutral500 }} />
          <InputBase
            placeholder="Search systems"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ fontSize: 13, flex: 1, minWidth: 0 }}
            inputProps={{ 'aria-label': 'Search systems' }}
          />
        </Box>
        <Box
          sx={{
            gridArea: 'filters',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: 1,
            minWidth: 0,
            '@media (min-width: 1100px)': {
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-end',
            },
          }}
        >
          {/* Both call-scoped toggles gray out when the open call is not in
              view (ui#639): "Not updated only" is a current-cycle laggard
              signal with nothing to match, and "Open data call only" would
              empty the grid. The span wrappers keep the tooltips firing on the
              disabled controls. */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              flexWrap: 'wrap',
              alignItems: { xs: 'flex-start', sm: 'center' },
              gap: { xs: 1, sm: 2 },
              minWidth: 0,
              '@media (min-width: 1100px)': {
                flexWrap: 'nowrap',
                gap: 1,
                flexShrink: 0,
              },
            }}
          >
            <Box sx={{ display: 'flex', minWidth: 0, flexShrink: 0 }}>
              <Tooltip title={callScopeHint}>
                <span>
                  <CompactSwitchLabel
                    checked={openCallOnly}
                    onChange={setOpenCallOnly}
                    label="Open data call only"
                    disabled={!openCallInView}
                  />
                </span>
              </Tooltip>
            </Box>
            <Box sx={{ display: 'flex', minWidth: 0, flexShrink: 0 }}>
              <Tooltip title={callScopeHint}>
                <span>
                  <CompactSwitchLabel
                    checked={notUpdatedOnly}
                    onChange={setNotUpdatedOnly}
                    label="Not updated only"
                    disabled={!openCallInView}
                  />
                </span>
              </Tooltip>
            </Box>
            <Box sx={{ display: 'flex', minWidth: 0, flexShrink: 0 }}>
              <CompactSwitchLabel
                checked={showDecommissioned}
                onChange={setShowDecommissioned}
                label="Show decommissioned"
              />
            </Box>
          </Box>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: 'minmax(0, 1fr)',
                sm: 'repeat(2, minmax(220px, 1fr))',
              },
              gap: 1,
              minWidth: 0,
              '@media (min-width: 1100px)': {
                display: 'flex',
                alignItems: 'center',
                flexShrink: 0,
              },
            }}
          >
            {/* Environment facet only renders when the rows span more than one
              category - a single-value filter costs toolbar width for nothing. */}
            {envOptions.length > 1 && (
              <Autocomplete
                size="small"
                options={envOptions}
                value={envFilter === 'all' ? null : envFilter}
                onChange={(_event, env) => setEnvFilter(env ?? 'all')}
                sx={{
                  width: '100%',
                  '@media (min-width: 1100px)': {
                    width: 170,
                    flexShrink: 0,
                  },
                  ...compactAutocompleteSx,
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="All environments"
                    inputProps={{
                      ...params.inputProps,
                      'aria-label': 'Filter by environment',
                    }}
                  />
                )}
              />
            )}
            <Autocomplete
              size="small"
              options={opdivs}
              getOptionLabel={(od) => od.code}
              isOptionEqualToValue={(option, value) =>
                option.opdiv_id === value.opdiv_id
              }
              value={
                opdivFilter === 'all'
                  ? null
                  : opdivs.find((od) => od.opdiv_id === opdivFilter) ?? null
              }
              onChange={(_event, od) =>
                setOpDivFilter(od ? od.opdiv_id : 'all')
              }
              renderOption={(props, option) => {
                const { key, ...rest } = props
                return (
                  <li key={key} {...rest}>
                    <Box
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        width: '100%',
                      }}
                    >
                      <Typography sx={{ fontSize: 13, fontWeight: 600 }}>
                        {option.code}
                      </Typography>
                      <Typography
                        sx={{ fontSize: 12, color: colors.neutral500 }}
                      >
                        {option.name}
                      </Typography>
                    </Box>
                  </li>
                )
              }}
              sx={{
                width: '100%',
                '@media (min-width: 1100px)': {
                  width: 180,
                  flexShrink: 0,
                },
                ...compactAutocompleteSx,
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  placeholder="All OpDivs"
                  inputProps={{
                    ...params.inputProps,
                    'aria-label': 'Filter by OpDiv',
                  }}
                />
              )}
            />
          </Box>
        </Box>
        <Button
          variant="text"
          color="primary"
          size="small"
          onClick={handleClearAll}
          disabled={!hasActiveFilters}
          sx={{
            gridArea: 'clear',
            justifySelf: 'stretch',
            alignSelf: 'stretch',
            flexShrink: 0,
            whiteSpace: 'nowrap',
            fontSize: 13,
            fontWeight: 600,
            textTransform: 'none',
          }}
        >
          Clear filters
        </Button>
      </Box>
      {/* Toolbar-row captions crowd the filter cluster and wrap it (ui#639),
          so the call-scope notice renders as its own slim banner between the
          filters and the column headers. */}
      {/* role="status" rather than MUI's default role="alert": this is a
          standing contextual notice, and an assertive role would interrupt
          screen readers at mount and on every year switch.

          The live region is the keyboard- and screen-reader-reachable
          counterpart of the disabled switches' hover tooltips, so it has to
          actually announce. That is why the wrapper stays mounted and only its
          contents change: a live region inserted into the DOM at the same
          moment as its text is generally not announced, so gating the region
          itself on the condition would have made it silent in exactly the
          cases it exists to cover. */}
      <Box role="status" aria-live="polite">
        {!openCallInView && (
          // role="presentation" strips MUI Alert's default role="alert" so the
          // message is announced once by the polite wrapper, not twice.
          <Alert
            severity="info"
            role="presentation"
            sx={{ borderRadius: 0, py: 0 }}
          >
            {hasOpenCall
              ? 'The open data call is not in the selected view'
              : "No open data call; showing each system's most recently updated call"}
          </Alert>
        )}
      </Box>
    </>
  )
}

/**
 * The FISMA systems table on the dashboard. Renders the systems list with a
 * bar+value+tier score, the data-call progress cell (ztmf#299), OpDiv badge
 * and status chip, plus row actions to open the questionnaire, pillar scores,
 * and system detail. Search is shared with the header box; environment, OpDiv,
 * not-updated and decommissioned filters narrow the rows.
 * @param {FismaTableProps} props - Component props.
 * @returns {JSX.Element} The systems table card.
 */
export default function FismaTable({
  scores,
  selectedRows,
  onSelectionChange,
  progress,
  systemCallMap = {},
  chosenCallMap = {},
  notUpdatedOnly: notUpdatedOnlyProp,
  onNotUpdatedOnlyChange,
}: FismaTableProps) {
  // Selection mode is opt-in: the parent enables it by passing handlers. This
  // keeps the table usable on pages that don't surface an Export CSV action.
  const selectionEnabled =
    selectedRows !== undefined && onSelectionChange !== undefined
  const accessibleGrid = useAccessibleGrid()
  const [gridBoxRef, moreRight] = useHorizontalOverflow(
    '.MuiDataGrid-virtualScroller'
  )
  const {
    fismaSystems,
    latestDataCallId,
    selectedDatacall,
    activeDatacallIds,
    datacalls,
    userInfo,
    datacenterEnvironments,
    opdivs,
    showDecommissioned,
    setShowDecommissioned,
    dashboardSearch,
    setDashboardSearch,
  } = useContextProp()
  const activeDataCallId = selectedDatacall?.datacallid ?? latestDataCallId
  const hasSystemDetailAccess = hasSystemAccess(userInfo)
  const navigate = useNavigate()
  const [opdivFilter, setOpDivFilter] = useState<number | 'all'>('all')
  const [envFilter, setEnvFilter] = useState<string | 'all'>('all')
  const [notUpdatedOnlyState, setNotUpdatedOnlyState] = useState(false)
  // Controlled when the parent passes notUpdatedOnly (Home's summary tiles set it).
  const notUpdatedOnly = notUpdatedOnlyProp ?? notUpdatedOnlyState
  const setNotUpdatedOnly = useCallback(
    (value: boolean) => {
      if (notUpdatedOnlyProp === undefined) setNotUpdatedOnlyState(value)
      onNotUpdatedOnlyChange?.(value)
    },
    [notUpdatedOnlyProp, onNotUpdatedOnlyChange]
  )
  const [openCallOnly, setOpenCallOnly] = useState(false)

  // "Latest by deadline" is not the same as "still open". Once the newest
  // call's deadline has passed there is no active cycle at all, so nothing is
  // "current" - every row must render past-call (Complete/Incomplete) rather
  // than the "0/40 Not updated" laggard framing (ztmf-ui#542).
  const latestDeadlinePassed = useMemo(() => {
    if (!latestDataCallId) return false
    const latest = datacalls.find((d) => d.datacallid === latestDataCallId)
    return latest ? new Date() > new Date(latest.deadline) : false
  }, [datacalls, latestDataCallId])

  // Whether the call a given row is displaying (chosen by most-recently-updated
  // in buildDashboardMaps) is the current/active one: the latest-by-deadline
  // call AND that call is still open. The Data Call Progress column's
  // current-cycle framing (the "0/40 Not updated" laggard chip and the
  // not-updated filter) only makes sense then; a past/closed call shows a
  // neutral Complete/Incomplete chip instead (ztmf#537). Rows without a chosen
  // call, or before latestDataCallId has loaded, keep the current rendering.
  // buildDashboardMaps fills chosenCallMap and systemCallMap for the same key
  // set, so this state also drives the questionnaire action and export target.
  const isRowCurrentCall = useCallback(
    (fismasystemid: number): boolean => {
      const chosen = chosenCallMap[fismasystemid]
      if (!latestDataCallId || chosen == null) return true
      return chosen === latestDataCallId && !latestDeadlinePassed
    },
    [chosenCallMap, latestDataCallId, latestDeadlinePassed]
  )

  // Whether a row's call is judged on confirmations once closed (FY26 onward,
  // ztmf-misc#492).
  const isRowConfirmationsTracked = useCallback(
    (fismasystemid: number): boolean => {
      const chosen = chosenCallMap[fismasystemid]
      const call = datacalls.find((d) => d.datacallid === chosen)
      return tracksConfirmations(call?.fiscal_year)
    },
    [chosenCallMap, datacalls]
  )

  // Whether any data call is open at all, and whether that open call is part
  // of what the table is showing. The year picker can select a historical
  // group while a newer call is open; in that view no row is current, so the
  // call-scoped toggles ("Not updated only", "Open data call only") and the
  // past-call graying key on the viewed calls, not the calendar (ui#639).
  // Without the in-view check the first toggle silently empties the grid (the
  // reported bug) and the second keeps only rows with no call data.
  const hasOpenCall = Boolean(latestDataCallId) && !latestDeadlinePassed
  const openCallInView = isOpenCallInView(
    latestDataCallId,
    latestDeadlinePassed,
    activeDatacallIds
  )
  // The call-scoped facets only mean something while the open call is in
  // view (their switches gray out otherwise). Drop any stored true when it is
  // not, so a year-picker move to a historical group, or a /datacalls refetch
  // that flips the newest call closed, cannot leave an invisible filter
  // emptying the grid (ui#639). (openness is evaluated when datacalls load,
  // not continuously, so a deadline passing while the page sits open takes
  // effect on the next fetch or reload.)
  useEffect(() => {
    if (openCallInView) return
    setNotUpdatedOnly(false)
    setOpenCallOnly(false)
  }, [openCallInView, setNotUpdatedOnly])

  // When a system has scores in more than one active call, the questionnaire
  // button opens a small picker (#467) instead of guessing which call to open.
  const [callPicker, setCallPicker] = useState<{
    anchor: HTMLElement
    fismasystemid: number
    calls: datacall[]
  } | null>(null)
  // The questionnaire route is keyed on fismasystemid (#732); the chosen call
  // rides along in route state.
  const openQuestionnaire = (
    fismasystemid: number,
    call: datacall | undefined
  ) => {
    navigate(questionnairePath(fismasystemid), {
      state: {
        datacallid: call?.datacallid ?? activeDataCallId,
        datacall: call?.datacall,
        deadline: call?.deadline,
      },
    })
  }

  const opdivCodeMap = useMemo(() => {
    const map: Record<number, string> = {}
    for (const od of opdivs) map[od.opdiv_id] = od.code
    return map
  }, [opdivs])

  // Raw datacenterenvironment -> category label, from the vocabulary in
  // context. Drives the Environment filter options, row matching, and the
  // Data center column labels. Falls back to the raw value until the
  // vocabulary loads or for any unmapped legacy value.
  const categoryMap = useMemo(
    () => toCategoryMap(datacenterEnvironments),
    [datacenterEnvironments]
  )
  const envLabel = useCallback(
    (raw: string | null | undefined): string =>
      raw ? categoryMap[raw] ?? raw : '',
    [categoryMap]
  )

  // Only offer facet values that actually appear in the rows, in the
  // vocabulary's curated order so the filter matches the system-form
  // dropdown order rather than alphabetical.
  const envOptions = useMemo(() => {
    const present = new Set<string>()
    for (const system of fismaSystems) {
      const category = envLabel(system.datacenterenvironment)
      if (category) present.add(category)
    }
    const ordered: string[] = []
    const seen = new Set<string>()
    for (const dce of datacenterEnvironments) {
      if (present.has(dce.category) && !seen.has(dce.category)) {
        seen.add(dce.category)
        ordered.push(dce.category)
      }
    }
    // Raw values with no vocabulary mapping still appear as their own facet.
    for (const value of present) {
      if (!seen.has(value)) {
        seen.add(value)
        ordered.push(value)
      }
    }
    return ordered
  }, [fismaSystems, envLabel, datacenterEnvironments])

  // Drop a selected environment that is no longer offered (e.g. the
  // decommissioned toggle refetched the rows) so the grid never over-filters
  // via an invisible control.
  useEffect(() => {
    if (envFilter !== 'all' && !envOptions.includes(envFilter)) {
      setEnvFilter('all')
    }
  }, [envFilter, envOptions])

  const rows = useMemo(() => {
    const facetFilteredRows = fismaSystems.filter((s) => {
      if (openCallOnly && !isRowCurrentCall(s.fismasystemid)) return false
      if (opdivFilter !== 'all' && s.opdiv_id !== opdivFilter) return false
      if (
        envFilter !== 'all' &&
        envLabel(s.datacenterenvironment) !== envFilter
      )
        return false
      if (
        notUpdatedOnly &&
        !isNotUpdated(
          progress?.[s.fismasystemid],
          isRowCurrentCall(s.fismasystemid)
        )
      )
        return false
      return true
    })

    return applyDashboardSearch(
      facetFilteredRows,
      dashboardSearch,
      opdivCodeMap
    )
  }, [
    fismaSystems,
    opdivFilter,
    envFilter,
    envLabel,
    notUpdatedOnly,
    openCallOnly,
    progress,
    isRowCurrentCall,
    dashboardSearch,
    opdivCodeMap,
  ])

  const columns: GridColDef[] = [
    {
      field: 'fismaname',
      headerName: 'System',
      flex: 2,
      minWidth: 240,
      hideable: false,
      renderCell: (params: GridRenderCellParams) => {
        const subtitle = params.row.mission || params.row.component || ''
        return (
          <Tooltip
            title={
              subtitle
                ? `${params.row.fismaname} - ${subtitle}`
                : params.row.fismaname
            }
            placement="top"
            arrow
          >
            <Box sx={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
              <Link
                to={`/systems/${params.row.fismasystemid}`}
                style={{
                  color: colors.ink,
                  fontWeight: 600,
                  fontSize: 14,
                  textDecoration: 'none',
                  display: 'block',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {params.row.fismaname}
              </Link>
              {subtitle && (
                <Typography
                  noWrap
                  sx={{
                    fontSize: 12,
                    fontWeight: 500,
                    color: colors.neutral500,
                    mt: 0.25,
                  }}
                >
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Tooltip>
        )
      },
    },
    {
      field: 'fismaacronym',
      headerName: 'Acronym',
      flex: 0.7,
      minWidth: 90,
      renderCell: (params) => (
        <Typography
          sx={{
            fontFamily: fonts.mono,
            fontSize: 13,
            fontWeight: 600,
            color: colors.ink,
          }}
        >
          {params.row.fismaacronym}
        </Typography>
      ),
    },
    {
      field: 'datacenterenvironment',
      headerName: 'Data center',
      flex: 1,
      minWidth: 130,
      valueGetter: (params) => envLabel(params.row.datacenterenvironment),
      renderCell: (params) => {
        const value = String(params.value || '-')
        return (
          <Tooltip title={value} placement="top" arrow>
            <Typography
              noWrap
              sx={{ width: '100%', fontSize: 13, color: colors.neutral700 }}
            >
              {value}
            </Typography>
          </Tooltip>
        )
      },
    },
    {
      field: 'fips',
      headerName: 'FIPS',
      flex: 0.7,
      minWidth: 90,
      valueGetter: (params) => params.row.fips ?? '',
      renderCell: (params) => {
        const value = String(params.value || '-')
        return (
          <Tooltip title={value} placement="top" arrow>
            <Typography
              noWrap
              sx={{ width: '100%', fontSize: 13, color: colors.neutral700 }}
            >
              {value}
            </Typography>
          </Tooltip>
        )
      },
    },
    {
      // Bound directly to the backend-resolved isso_name (populated for both
      // CMS and HHS systems). Replaces the old issoemail.split('@') derivation,
      // which rendered blank for HHS systems and crashed the sort on null
      // emails (ztmf-ui#450).
      field: 'isso_name',
      headerName: 'ISSO',
      flex: 1.1,
      minWidth: 140,
      valueGetter: (value) => value.row.isso_name ?? '',
      renderCell: (params) => {
        const value = params.row.isso_name || '-'
        return (
          <Tooltip title={value} placement="top" arrow>
            <Typography
              noWrap
              sx={{ width: '100%', fontSize: 13, color: colors.ink }}
            >
              {value}
            </Typography>
          </Tooltip>
        )
      },
    },
    {
      field: 'opdiv',
      headerName: 'OpDiv',
      flex: 0.8,
      minWidth: 100,
      valueGetter: (params) =>
        params.row.opdiv_id
          ? formatOpDivCode(opdivCodeMap[params.row.opdiv_id] ?? '')
          : '',
      renderCell: (params) =>
        params.value ? <CodeBadge code={String(params.value)} /> : null,
    },
    {
      field: 'Score',
      headerName: 'Zero Trust Score',
      type: 'number',
      width: 150,
      align: 'left',
      headerAlign: 'left',
      hideable: false,
      valueGetter: (value) => scoreSortValue(scores[value.row.fismasystemid]),
      renderCell: (params) => {
        const entry = scores[params.row.fismasystemid]
        return <ScoreDisplay score={entry?.score} tier={entry?.tier} stacked />
      },
    },
    {
      // Questionnaire progress for the row's data call (ztmf#299). The
      // fraction counts answers genuinely edited this cycle - answers
      // pre-populated from the previous data call do not count until a
      // user saves them. Ascending sort is the triage order: not-updated
      // systems first, then by completion fraction.
      field: 'datacallprogress',
      headerName: 'Data Call Progress',
      // valueGetter returns a numeric sort key, so the column must sort as a
      // number - otherwise the grid string-compares and "1.5" sorts before
      // "-1". type: 'number' also right-aligns by default, overridden below.
      type: 'number',
      width: 190,
      align: 'center',
      headerAlign: 'center',
      valueGetter: (value) =>
        progressSortValue(
          progress?.[value.row.fismasystemid],
          isRowCurrentCall(value.row.fismasystemid),
          isRowConfirmationsTracked(value.row.fismasystemid)
        ),
      renderCell: (params) => (
        <ProgressCell
          entry={progress?.[params.row.fismasystemid]}
          isCurrentCall={isRowCurrentCall(params.row.fismasystemid)}
          confirmationsTracked={isRowConfirmationsTracked(
            params.row.fismasystemid
          )}
        />
      ),
    },
    // No Status column: the decommissioned toggle swaps the fetch, so the
    // table is always all-active or all-decommissioned and a per-row status
    // could never differ within a view. Revisit if the views ever mix.
    {
      field: 'actions',
      headerName: 'Actions',
      headerAlign: 'center',
      align: 'center',
      width: 130,
      minWidth: 130,
      hideable: false,
      sortable: false,
      disableColumnMenu: true,
      renderCell: (params: GridRenderCellParams) => {
        // The system's own call(s) among the active ones, newest first. One
        // call opens directly; more than one opens a picker so the user
        // chooses which to open (#467).
        const rowCallObjs = sortDatacallsByDeadline(
          (systemCallMap[params.row.fismasystemid] ?? [])
            .map((id) => datacalls.find((d) => d.datacallid === id))
            .filter((d): d is datacall => Boolean(d))
        )
        return (
          <>
            <Tooltip title="Questionnaire">
              <span>
                <GridActionsCellItem
                  icon={
                    <QuestionAnswerOutlinedIcon
                      fontSize="small"
                      sx={{ color: colors.neutral700 }}
                    />
                  }
                  key={`question-${params.row.fismasystemid}`}
                  label={`View Questionnaire for ${params.row.fismaname}`}
                  role="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    if (rowCallObjs.length > 1) {
                      setCallPicker({
                        anchor: event.currentTarget,
                        fismasystemid: params.row.fismasystemid,
                        calls: rowCallObjs,
                      })
                      return
                    }
                    openQuestionnaire(
                      params.row.fismasystemid,
                      resolveQuestionnaireCall(
                        params.row.fismasystemid,
                        chosenCallMap,
                        systemCallMap,
                        datacalls,
                        activeDataCallId,
                        activeDatacallIds
                      )
                    )
                  }}
                  color="inherit"
                />
              </span>
            </Tooltip>
            <Tooltip title="Pillar scores">
              <span>
                <GridActionsCellItem
                  icon={
                    <BarChartIcon
                      fontSize="small"
                      sx={{ color: colors.neutral700 }}
                    />
                  }
                  key={`chart-${params.row.fismasystemid}`}
                  label={`View Pillar Scores for ${params.row.fismaname}`}
                  role="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    navigate(
                      `/systems/${params.row.fismasystemid}/pillar-scores`
                    )
                  }}
                  color="inherit"
                />
              </span>
            </Tooltip>
            {hasSystemDetailAccess && (
              <Tooltip title="System details">
                <span>
                  <GridActionsCellItem
                    icon={
                      <VisibilityIcon
                        fontSize="small"
                        sx={{ color: colors.neutral700 }}
                      />
                    }
                    key={`view-${params.row.fismasystemid}`}
                    label={`View system details for ${params.row.fismaname}`}
                    role="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      navigate(`/systems/${params.row.fismasystemid}`)
                    }}
                    color="inherit"
                  />
                </span>
              </Tooltip>
            )}
          </>
        )
      },
    },
  ]

  return (
    <Box
      sx={{
        backgroundColor: colors.white,
        border: `1px solid ${colors.neutral200}`,
        borderRadius: `${radius.card}px`,
        overflow: 'hidden',
      }}
    >
      <TableToolbar
        count={rows.length}
        search={dashboardSearch}
        setSearch={setDashboardSearch}
        opdivs={opdivs}
        opdivFilter={opdivFilter}
        setOpDivFilter={setOpDivFilter}
        envOptions={envOptions}
        envFilter={envFilter}
        setEnvFilter={setEnvFilter}
        notUpdatedOnly={notUpdatedOnly}
        setNotUpdatedOnly={setNotUpdatedOnly}
        openCallOnly={openCallOnly}
        setOpenCallOnly={setOpenCallOnly}
        hasOpenCall={hasOpenCall}
        openCallInView={openCallInView}
        showDecommissioned={showDecommissioned}
        setShowDecommissioned={setShowDecommissioned}
      />
      {/* Fixed grid height (parity with main): the grid scrolls its rows
          internally while the page scrolls around the card. */}
      <Box ref={gridBoxRef} sx={{ height: 600, width: '100%' }}>
        <DataGrid
          {...accessibleGrid}
          className={moreRight ? 'has-more-right' : undefined}
          rows={rows}
          columns={columns}
          getRowId={(row) => row.fismasystemid}
          // De-emphasize rows displaying a closed call while the open call is
          // in view (ui#639). Only in that mixed view: between calls, or on a
          // historical year, every row is past-call and graying the whole grid
          // distinguishes nothing. The Data Call column carries the same state
          // as text.
          getRowClassName={(params) =>
            openCallInView && !isRowCurrentCall(params.row.fismasystemid)
              ? 'past-call-row'
              : ''
          }
          rowHeight={60}
          // Clicks on the row body navigate (handled by the System link in
          // the first column); only the checkbox toggles selection.
          disableRowSelectionOnClick
          checkboxSelection={selectionEnabled}
          rowSelectionModel={selectionEnabled ? selectedRows : undefined}
          onRowSelectionModelChange={
            selectionEnabled
              ? (ids) => onSelectionChange!(ids.map((id) => Number(id)))
              : undefined
          }
          // Selectable when the system has a score OR is genuinely in the
          // call (progress row with questions expected): a never-started
          // system's empty answer sheet is a legitimate export target, and
          // excluding it silently broke select-all counts (#682).
          isRowSelectable={
            selectionEnabled
              ? (params: GridRowParams) =>
                  isSystemSelectable(params.row.fismasystemid, scores, progress)
              : undefined
          }
          disableColumnSelector
          // Render every column, not just the ones on screen, so the sticky
          // actions column is always in the DOM while the grid scrolls.
          columnBuffer={columns.length}
          // Each table already has its own search + filters in the toolbar.
          // The DataGrid's per-column 3-dot menu adds nothing here and its
          // built-in filter popup conflicts with the CMS DSG global styles
          // (overlapping labels). Disable it on every column.
          disableColumnMenu
          initialState={{
            pagination: { paginationModel: { pageSize: 25, page: 0 } },
          }}
          pageSizeOptions={PAGE_SIZES}
          slots={{ footer: DataGridPaginationFooter }}
          sx={{
            height: '100%',
            border: 'none',
            // On a narrow window the grid scrolls sideways. The actions
            // column sticks to the right edge so the row's buttons stay in
            // reach, and a soft shade on its left shows there are more
            // columns under it until the user reaches the last one. Pinning
            // is a DataGrid Pro feature, so this is plain CSS sticky. The
            // cell needs a solid background to hide what scrolls under it,
            // so the row's hover and selected tints are layered on white.
            '& .MuiDataGrid-row': {
              '--actions-tint': 'transparent',
            },
            '& .MuiDataGrid-row:hover': {
              '--actions-tint': (theme: Theme) => theme.palette.action.hover,
            },
            '& .MuiDataGrid-row.Mui-selected': {
              '--actions-tint': (theme: Theme) =>
                alpha(
                  theme.palette.primary.main,
                  theme.palette.action.selectedOpacity
                ),
            },
            '& .MuiDataGrid-row.Mui-selected:hover': {
              '--actions-tint': (theme: Theme) =>
                alpha(
                  theme.palette.primary.main,
                  theme.palette.action.selectedOpacity +
                    theme.palette.action.hoverOpacity
                ),
            },
            '& .MuiDataGrid-cell[data-field="actions"], & .MuiDataGrid-columnHeader[data-field="actions"]':
              {
                position: 'sticky',
                right: 0,
                zIndex: 2,
              },
            '& .MuiDataGrid-cell[data-field="actions"]': {
              backgroundColor: colors.white,
              backgroundImage:
                'linear-gradient(var(--actions-tint), var(--actions-tint))',
            },
            '& .past-call-row .MuiDataGrid-cell[data-field="actions"]': {
              backgroundColor: colors.neutral50,
            },
            // The grid moves its header row with a transform instead of
            // scrolling it, so sticky alone leaves the header behind. Shift
            // it back by the body's scroll distance.
            '& .MuiDataGrid-columnHeader[data-field="actions"]': {
              backgroundColor: colors.neutral50,
              transform: 'translateX(var(--scroll-left, 0px))',
            },
            '&.has-more-right [data-field="actions"]': {
              boxShadow: `inset 1px 0 0 ${colors.neutral200}, -12px 0 12px -12px ${alpha(colors.neutral900, 0.3)}`,
            },
            '& .MuiDataGrid-columnHeaders': {
              backgroundColor: colors.neutral50,
            },
            // Hairline row separators per the redesign spec.
            '& .MuiDataGrid-cell': {
              borderBottom: `1px solid ${colors.neutral100}`,
            },
            // Subtle rounded-hover background on the row action icon buttons.
            '& .MuiDataGrid-actionsCell .MuiIconButton-root:hover, & [data-field="actions"] .MuiButtonBase-root:hover':
              {
                backgroundColor: colors.neutral100,
              },
            // De-emphasis must not dim interactive elements: whole-row
            // opacity would drop the name link, checkbox, and action icons
            // below WCAG contrast minima while they stay clickable. Tint the
            // row background and mute the plain-text columns by field, so
            // the name link, chips, badges, and score keep their own
            // full-contrast colors (the Data Call column also names the
            // older call outright). neutral500 on neutral50 holds AA.
            '& .past-call-row': {
              backgroundColor: colors.neutral50,
            },
            '& .past-call-row .MuiDataGrid-cell': {
              color: colors.neutral500,
            },
            '& .past-call-row [data-field="fismaacronym"] .MuiTypography-root, & .past-call-row [data-field="isso_name"] .MuiTypography-root, & .past-call-row [data-field="fismaname"] .MuiTypography-root':
              {
                color: colors.neutral500,
              },
          }}
        />
      </Box>
      <Menu
        anchorEl={callPicker?.anchor ?? null}
        open={Boolean(callPicker)}
        onClose={() => setCallPicker(null)}
        MenuListProps={{ 'aria-label': 'Open which data call' }}
      >
        <ListSubheader>Open which data call?</ListSubheader>
        {callPicker?.calls.map((call) => {
          const isClosed = new Date() > new Date(call.deadline)
          const deadlineLabel = formatDate(call.deadline)
          return (
            <MenuItem
              key={call.datacallid}
              onClick={() => {
                openQuestionnaire(callPicker.fismasystemid, call)
                setCallPicker(null)
              }}
            >
              <ListItemText
                primary={call.datacall}
                secondary={`${isClosed ? 'Closed' : 'Active'} - deadline ${deadlineLabel}`}
              />
            </MenuItem>
          )
        })}
      </Menu>
    </Box>
  )
}

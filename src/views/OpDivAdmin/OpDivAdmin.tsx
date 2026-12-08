import { useEffect, useMemo, useState } from 'react'
import { useNavigate, Link as RouterLink } from 'react-router-dom'
import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import BlockIcon from '@mui/icons-material/Block'
import {
  Autocomplete,
  FormControlLabel,
  InputBase,
  OutlinedInput,
  Switch,
  TextField,
} from '@mui/material'
import Field, { fieldInputSx } from '@/components/ui/Field'
import SearchIcon from '@mui/icons-material/Search'
import Modal from '@/components/ui/Modal'
import CompactSwitchLabel from '@/components/ui/CompactSwitchLabel'
import { DataGrid, GridActionsCellItem, GridColDef } from '@mui/x-data-grid'
import useAccessibleGrid from '@/hooks/useAccessibleGrid'
import useStickyActionsColumn, {
  stickyActionsSx,
} from '@/hooks/useStickyActionsColumn'
import BreadCrumbs from '@/components/BreadCrumbs/BreadCrumbs'
import ConfirmDialog from '@/components/ConfirmDialog/ConfirmDialog'
import PageHeader from '@/components/ui/PageHeader'
import StatusChip, { CodeBadge } from '@/components/ui/StatusChip'
import DataGridPaginationFooter from '@/components/ui/DataGridPaginationFooter'
import { colors, radius } from '@/theme/tokens'
import { useContextProp } from '../Title/Context'
import { Routes, opdivDashboardPath } from '@/router/constants'
import { useCreateOpDiv, useUpdateOpDiv, type OpDivInput } from '@/utils/opdivs'
import { useSetOpDivDelegateEnabled } from '@/utils/delegates'
import { isUnscopedWriteAdmin } from '@/utils/userRoles'
import { parseApiError } from '@/utils/apiErrors'
import { isAuthHandled, notify } from '@/utils/notify'
import type { OpDiv } from '@/types'
import { focusWithinRing } from '@/components/ui/focusRing'

const CODE_MAX = 16
const NAME_MAX = 128

type FormState = { code: string; name: string; is_parent: boolean }
const EMPTY_FORM: FormState = { code: '', name: '', is_parent: false }

type TypeFilter = 'all' | 'parent' | 'child'

const TYPE_FILTER_OPTIONS: {
  value: Exclude<TypeFilter, 'all'>
  label: string
}[] = [
  { value: 'parent', label: 'Parent' },
  { value: 'child', label: 'Child' },
]

interface OpDivsToolbarProps {
  search: string
  setSearch: (value: string) => void
  typeFilter: TypeFilter
  setTypeFilter: (value: TypeFilter) => void
  showDeactivated: boolean
  setShowDeactivated: (value: boolean) => void
}

/**
 * Toolbar inside the Manage OpDivs table card. Mirrors the Dashboard /
 * Users table toolbars: search input + Type filter + "Show deactivated"
 * toggle, all right-aligned and sharing a uniform 30px row.
 */
function OpDivsToolbar({
  search,
  setSearch,
  typeFilter,
  setTypeFilter,
  showDeactivated,
  setShowDeactivated,
}: OpDivsToolbarProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        // Wraps onto more lines when the window is too narrow for one,
        // instead of squeezing the search box and filters. Wrapped lines
        // start on the left, so they don't leave a ragged gap there.
        flexWrap: 'wrap',
        justifyContent: { xs: 'flex-start', md: 'flex-end' },
        gap: 1.5,
        px: 2.25,
        py: 1.5,
        borderBottom: `1px solid ${colors.neutral200}`,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 1.5,
          height: 30,
          border: `1px solid ${colors.neutral200}`,
          borderRadius: `${radius.md}px`,
          ...focusWithinRing,
        }}
      >
        <SearchIcon sx={{ fontSize: 14, color: colors.neutral500 }} />
        <InputBase
          placeholder="Search by code or name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ fontSize: 13, width: 220 }}
          inputProps={{ 'aria-label': 'Search OpDivs' }}
        />
      </Box>
      <Autocomplete
        size="small"
        options={TYPE_FILTER_OPTIONS}
        getOptionLabel={(opt) => opt.label}
        isOptionEqualToValue={(option, value) => option.value === value.value}
        value={
          typeFilter === 'all'
            ? null
            : TYPE_FILTER_OPTIONS.find((opt) => opt.value === typeFilter) ??
              null
        }
        onChange={(_event, opt) =>
          setTypeFilter((opt?.value ?? 'all') as TypeFilter)
        }
        sx={{
          width: 140,
          '& .MuiInputBase-root': {
            height: 30,
            fontSize: 13,
            py: '0 !important',
          },
          '& .MuiAutocomplete-input': { py: '0 !important' },
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder="Type"
            inputProps={{
              ...params.inputProps,
              'aria-label': 'Filter by type',
            }}
          />
        )}
      />
      <CompactSwitchLabel
        checked={showDeactivated}
        onChange={setShowDeactivated}
        label="Show deactivated"
      />
    </Box>
  )
}

export default function OpDivAdmin() {
  const navigate = useNavigate()
  const accessibleGrid = useAccessibleGrid()
  const {
    userInfo,
    fismaSystems,
    opdivs: rows,
    opdivsLoaded,
  } = useContextProp()
  // OWNER manages OpDivs fully (create / edit / activate). HHS admin reaches
  // the page only to flip the per-OpDiv System Delegate toggle - every other
  // control stays OWNER-only. The backend enforces both boundaries (OpDiv
  // CRUD is OWNER-only; the delegate-toggle endpoint is OWNER + HHS admin).
  const isOwner = userInfo.role === 'OWNER'
  const canAccess = isUnscopedWriteAdmin(userInfo)
  const canManage = isOwner
  const canToggleDelegate = canAccess

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<OpDiv | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [pendingToggle, setPendingToggle] = useState<OpDiv | null>(null)
  // Toolbar filter state: search threads into the DataGrid as a quick-filter,
  // type narrows the row set client-side so the /opdivs response shape stays
  // unchanged. showDeactivated swaps the visible set between active-only and
  // deactivated-only, mirroring the Users / Dashboard toggles.
  const [search, setSearch] = useState<string>('')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [showDeactivated, setShowDeactivated] = useState<boolean>(false)
  const [pendingDelegateToggle, setPendingDelegateToggle] =
    useState<OpDiv | null>(null)
  // All three invalidate the shared OpDiv list on success, so the grid and
  // every other consumer refetch on their own.
  const createMutation = useCreateOpDiv()
  const updateMutation = useUpdateOpDiv()
  const delegateToggleMutation = useSetOpDivDelegateEnabled()
  // Shared failure path for the writes that have no inline field to route a
  // message into: an auth failure is already handled by the interceptor, and
  // anything else toasts the parsed API message.
  const notifyMutationError = (error: unknown) => {
    if (isAuthHandled(error)) return
    notify(parseApiError(error).message, 'error')
  }

  // Unscoped write admins (OWNER + HHS admin) reach the page; everyone else is
  // bounced, mirroring the redirect guard UserTable uses. The backend also
  // returns 403 on any mutation the caller isn't allowed to make.
  useEffect(() => {
    if (userInfo.role && !canAccess) {
      navigate(Routes.ROOT, { replace: true })
    }
  }, [userInfo.role, canAccess, navigate])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setFieldErrors({})
    setDialogOpen(true)
  }

  const openEdit = (row: OpDiv) => {
    setEditing(row)
    setForm({ code: row.code, name: row.name, is_parent: row.is_parent })
    setFieldErrors({})
    setDialogOpen(true)
  }

  const closeDialog = () => setDialogOpen(false)

  const validate = (): boolean => {
    const errors: Record<string, string> = {}
    const code = form.code.trim()
    const name = form.name.trim()
    if (!code || code.length > CODE_MAX)
      errors.code = `1-${CODE_MAX} characters required`
    if (!name || name.length > NAME_MAX)
      errors.name = `1-${NAME_MAX} characters required`
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSave = async () => {
    if (!validate()) return
    const input: OpDivInput = {
      code: form.code.trim(),
      name: form.name.trim(),
      is_parent: form.is_parent,
    }
    try {
      if (editing) {
        await updateMutation.mutateAsync({
          opdivId: editing.opdiv_id,
          input: { ...input, active: editing.active },
        })
      } else {
        await createMutation.mutateAsync(input)
      }
      notify(
        editing ? 'Saved - OpDiv updated' : 'Saved - OpDiv created',
        'success'
      )
      setDialogOpen(false)
    } catch (error) {
      if (isAuthHandled(error)) return
      const parsed = parseApiError(error)
      if (parsed.fieldErrors) {
        // Surface backend field-level validation inline (e.g. duplicate code).
        setFieldErrors(parsed.fieldErrors)
        return
      }
      notify(parsed.message, 'error')
    }
  }

  const handleConfirmToggle = async (confirm: boolean) => {
    const target = pendingToggle
    setPendingToggle(null)
    if (!confirm || !target) return
    try {
      await updateMutation.mutateAsync({
        opdivId: target.opdiv_id,
        input: {
          code: target.code,
          name: target.name,
          is_parent: target.is_parent,
          active: !target.active,
        },
      })
      notify(
        target.active ? 'Saved - OpDiv deactivated' : 'Saved - OpDiv activated',
        'success'
      )
    } catch (error) {
      notifyMutationError(error)
    }
  }

  // Count of FISMA systems per OpDiv for the "Systems" column. Read directly
  // off the systems list the root loader hydrates into context, so no extra
  // fetch is needed.
  const systemCountByOpDiv = useMemo(() => {
    const counts: Record<number, number> = {}
    for (const sys of fismaSystems) {
      if (sys.opdiv_id) counts[sys.opdiv_id] = (counts[sys.opdiv_id] ?? 0) + 1
    }
    return counts
  }, [fismaSystems])

  // Client-side filter: status (active vs deactivated) + Type. Search threads
  // through DataGrid's quick filter so it can match Code, Name, Type and
  // Systems uniformly.
  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (showDeactivated ? r.active : !r.active) return false
      if (typeFilter !== 'all') {
        const wantParent = typeFilter === 'parent'
        if (r.is_parent !== wantParent) return false
      }
      return true
    })
  }, [rows, typeFilter, showDeactivated])
  const quickFilterValues = search.trim()
    ? search.trim().split(/\s+/)
    : undefined

  // Subtitle counts shown under the page title.
  const activeCount = rows.filter((r) => r.active).length
  const deactivatedCount = rows.filter((r) => !r.active).length
  const subtitleParts: string[] = []
  if (activeCount > 0) subtitleParts.push(`${activeCount} active`)
  if (deactivatedCount > 0)
    subtitleParts.push(`${deactivatedCount} deactivated`)
  const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' · ') : ''

  const handleConfirmDelegateToggle = async (confirm: boolean) => {
    const target = pendingDelegateToggle
    setPendingDelegateToggle(null)
    if (!confirm || !target) return
    try {
      await delegateToggleMutation.mutateAsync({
        opdivId: target.opdiv_id,
        enabled: !target.system_delegate_enabled,
      })
      notify(
        target.system_delegate_enabled
          ? 'Saved - System Delegate disabled'
          : 'Saved - System Delegate enabled',
        'success'
      )
    } catch (error) {
      notifyMutationError(error)
    }
  }

  const columns: GridColDef[] = useMemo(() => {
    const cols: GridColDef[] = [
      {
        field: 'code',
        headerName: 'Code',
        flex: 0.6,
        minWidth: 110,
        renderCell: (params) => (
          <CodeBadge code={params.row.code} muted={!params.row.active} />
        ),
      },
      {
        field: 'name',
        headerName: 'Name',
        flex: 1.4,
        minWidth: 200,
        // A real anchor rather than an onRowClick handler: the row already
        // carries a delegate Switch and an actions column, and a row-level
        // handler would swallow or duplicate their clicks.
        renderCell: (params) => (
          <Link
            component={RouterLink}
            to={opdivDashboardPath(params.row.opdiv_id)}
            onClick={(event) => event.stopPropagation()}
            underline="hover"
            sx={{
              fontWeight: 600,
              fontSize: 14,
              color: params.row.active ? colors.ink : colors.neutral500,
            }}
          >
            {params.row.name}
          </Link>
        ),
      },
      {
        field: 'is_parent',
        headerName: 'Type',
        flex: 0.8,
        minWidth: 130,
        // Data model only has is_parent (boolean) - no parent_id reference -
        // so "Child" is the best we can offer without a backend change. When
        // parent_id lands we can show "Child of {parentCode}".
        valueGetter: (params) => (params.row.is_parent ? 'Parent' : 'Child'),
        renderCell: (params) => (
          <Typography
            sx={{
              fontSize: 13,
              color: params.row.active ? colors.neutral700 : colors.neutral500,
            }}
          >
            {params.row.is_parent ? 'Parent' : 'Child'}
          </Typography>
        ),
      },
      {
        field: 'systems',
        headerName: 'Systems',
        flex: 0.7,
        minWidth: 110,
        valueGetter: (params) => systemCountByOpDiv[params.row.opdiv_id] ?? 0,
        renderCell: (params) => {
          const count = systemCountByOpDiv[params.row.opdiv_id] ?? 0
          return (
            <Typography
              sx={{
                fontSize: 13,
                color: params.row.active ? colors.ink : colors.neutral500,
              }}
            >
              {count} {count === 1 ? 'system' : 'systems'}
            </Typography>
          )
        },
      },
      {
        field: 'active',
        headerName: 'Status',
        flex: 0.7,
        minWidth: 120,
        valueGetter: (params) => (params.row.active ? 'Active' : 'Deactivated'),
        renderCell: (params) =>
          params.row.active ? (
            <StatusChip label="Active" kind="active" />
          ) : (
            <StatusChip label="Deactivated" kind="neutral" />
          ),
      },
      {
        field: 'system_delegate_enabled',
        // Short visible header; the full spec label "Add System Delegate Role"
        // rides along as the header tooltip (description) and the switch's
        // aria-label, so it fits the grid without losing the exact wording.
        headerName: 'System Delegate',
        description: 'Add System Delegate Role',
        flex: 0.7,
        sortable: false,
        renderCell: (params) => {
          const row = params.row as OpDiv
          return (
            <Switch
              checked={row.system_delegate_enabled}
              disabled={!canToggleDelegate}
              onChange={() => setPendingDelegateToggle(row)}
              inputProps={{
                'aria-label': `Add System Delegate Role for ${row.code}`,
              }}
            />
          )
        },
      },
    ]
    // Create / edit / activate stay OWNER-only; HHS admin sees the grid but can
    // only flip the delegate toggle above.
    if (canManage) {
      cols.push({
        field: 'actions',
        type: 'actions',
        headerName: 'Actions',
        headerAlign: 'center',
        align: 'center',
        // Wider so a "Reactivate" text button fits on deactivated rows and
        // the edit + deactivate icon pair still has breathing room on active.
        width: 140,
        getActions: (params) => {
          const row = params.row as OpDiv
          if (!row.active) {
            // Deactivated row: show a single "Reactivate" outline button per
            // the mock, matching the Resend pattern on invited users.
            return [
              <Button
                key={`reactivate-${row.opdiv_id}`}
                variant="outlined"
                size="small"
                sx={{
                  minHeight: 28,
                  py: 0.25,
                  px: 1.5,
                  fontSize: 13,
                  color: colors.primary,
                  borderColor: colors.neutral200,
                }}
                onClick={() => setPendingToggle(row)}
              >
                Reactivate
              </Button>,
            ]
          }
          return [
            <GridActionsCellItem
              key={`edit-${row.opdiv_id}`}
              icon={
                <EditIcon fontSize="small" sx={{ color: colors.neutral700 }} />
              }
              label="Edit OpDiv"
              onClick={() => openEdit(row)}
              color="inherit"
            />,
            <GridActionsCellItem
              key={`deactivate-${row.opdiv_id}`}
              icon={
                <BlockIcon fontSize="small" sx={{ color: colors.neutral700 }} />
              }
              label="Deactivate OpDiv"
              onClick={() => setPendingToggle(row)}
              color="inherit"
            />,
          ]
        },
      })
    }
    return cols
  }, [systemCountByOpDiv, canManage, canToggleDelegate])
  const stickyActions = useStickyActionsColumn(columns.length)

  if (!canAccess) return null

  return (
    <Box
      sx={{
        pt: 3,
        pb: 4,
        // Natural document flow: the grid renders at its full height
        // (autoHeight) and the page scrolls, pushing the CMS footer down.
        boxSizing: 'border-box',
      }}
    >
      <PageHeader
        title="Manage OpDivs"
        subtitle={subtitle || undefined}
        breadcrumbs={
          <BreadCrumbs segmentLabels={{ opdivs: 'OpDivs', manage: 'Manage' }} />
        }
        actions={
          // Create stays OWNER-only; an HHS admin lands here just for the
          // System Delegate toggle.
          canManage ? (
            <Button
              variant="contained"
              color="primary"
              startIcon={<AddIcon />}
              onClick={openCreate}
            >
              Create OpDiv
            </Button>
          ) : undefined
        }
      />
      <Box
        sx={{
          backgroundColor: colors.white,
          border: `1px solid ${colors.neutral200}`,
          borderRadius: `${radius.card}px`,
          overflow: 'hidden',
        }}
      >
        <OpDivsToolbar
          search={search}
          setSearch={setSearch}
          typeFilter={typeFilter}
          setTypeFilter={setTypeFilter}
          showDeactivated={showDeactivated}
          setShowDeactivated={setShowDeactivated}
        />
        {/* Fixed grid height (parity with main): rows scroll inside the
            grid while the page scrolls around the card. */}
        <Box ref={stickyActions.ref} sx={{ height: 600, width: '100%' }}>
          <DataGrid
            {...accessibleGrid}
            // The actions column stays pinned to the right edge while the
            // grid scrolls sideways on a narrow window.
            {...stickyActions.gridProps}
            aria-label="Operating Divisions"
            rows={filteredRows}
            columns={columns}
            // Shared list may still be in flight (Title owns the fetch, #701);
            // show the loading overlay instead of a "No rows" flash.
            loading={!opdivsLoaded}
            getRowId={(row) => row.opdiv_id}
            getRowHeight={() => 64}
            filterModel={{ items: [], quickFilterValues }}
            initialState={{
              sorting: { sortModel: [{ field: 'code', sort: 'asc' }] },
              pagination: { paginationModel: { pageSize: 25, page: 0 } },
            }}
            pageSizeOptions={[25, 50, 100]}
            slots={{ footer: DataGridPaginationFooter }}
            disableColumnSelector
            // Table has its own search + filters in the toolbar; hide every
            // per-column 3-dot menu (its filter popup overlaps with the CMS
            // DSG global stylesheet too).
            disableColumnMenu
            disableRowSelectionOnClick
            sx={{
              height: '100%',
              border: 'none',
              backgroundColor: colors.white,
              ...stickyActionsSx,
              '& .MuiDataGrid-columnHeaders': {
                backgroundColor: colors.neutral50,
              },
              '& .MuiDataGrid-cell': {
                borderBottom: `1px solid ${colors.neutral100}`,
              },
            }}
          />
        </Box>
      </Box>

      <Modal
        open={dialogOpen}
        onClose={closeDialog}
        title={editing ? 'Edit OpDiv' : 'Create OpDiv'}
        size="sm"
        disableBackdropClose
        footer={
          <>
            <Button variant="text" color="inherit" onClick={closeDialog}>
              Cancel
            </Button>
            <Button variant="contained" color="primary" onClick={handleSave}>
              {editing ? 'Save changes' : 'Create OpDiv'}
            </Button>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Field
            id="opdiv-code"
            label="Code"
            required
            error={fieldErrors.code}
            helperText={`1-${CODE_MAX} characters`}
          >
            <OutlinedInput
              id="opdiv-code"
              fullWidth
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              error={!!fieldErrors.code}
              inputProps={{ maxLength: CODE_MAX }}
              sx={fieldInputSx}
            />
          </Field>
          <Field
            id="opdiv-name"
            label="Name"
            required
            error={fieldErrors.name}
            helperText={`1-${NAME_MAX} characters`}
          >
            <OutlinedInput
              id="opdiv-name"
              fullWidth
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              error={!!fieldErrors.name}
              inputProps={{ maxLength: NAME_MAX }}
              sx={fieldInputSx}
            />
          </Field>
          <FormControlLabel
            control={
              <Switch
                checked={form.is_parent}
                onChange={(e) =>
                  setForm({ ...form, is_parent: e.target.checked })
                }
              />
            }
            label="Parent (department) row"
          />
        </Box>
      </Modal>

      <ConfirmDialog
        title={
          pendingToggle?.active
            ? 'Confirm Deactivate OpDiv'
            : 'Confirm Activate OpDiv'
        }
        confirmationText={
          pendingToggle
            ? pendingToggle.active
              ? `Deactivate ${pendingToggle.code} - ${pendingToggle.name}? It will be hidden from default OpDiv lists and its code frees up for reuse.`
              : `Reactivate ${pendingToggle.code} - ${pendingToggle.name}?`
            : ''
        }
        open={pendingToggle !== null}
        onClose={() => setPendingToggle(null)}
        confirmClick={handleConfirmToggle}
        confirmLabel={pendingToggle?.active ? 'Deactivate' : 'Reactivate'}
      />

      <ConfirmDialog
        title={
          pendingDelegateToggle?.system_delegate_enabled
            ? 'Disable System Delegate'
            : 'Enable System Delegate'
        }
        confirmationText={
          pendingDelegateToggle
            ? pendingDelegateToggle.system_delegate_enabled
              ? `Turn off System Delegate self-service for ${pendingDelegateToggle.code} - ${pendingDelegateToggle.name}? ISSOs will no longer be able to add delegates to systems in this OpDiv.`
              : `Turn on System Delegate self-service for ${pendingDelegateToggle.code} - ${pendingDelegateToggle.name}? ISSOs will be able to add delegates to systems in this OpDiv.`
            : ''
        }
        open={pendingDelegateToggle !== null}
        onClose={() => setPendingDelegateToggle(null)}
        confirmClick={handleConfirmDelegateToggle}
        confirmLabel={
          pendingDelegateToggle?.system_delegate_enabled ? 'Disable' : 'Enable'
        }
      />
    </Box>
  )
}

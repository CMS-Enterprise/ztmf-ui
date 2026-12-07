import { screen, waitFor, fireEvent } from '@testing-library/react'
import { render } from '@testing-library/react'
import { act } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createTestQueryClient } from '@/test-utils/createTestQueryClient'
import { queryKeys } from '@/api/keys'
import { useDatacalls } from '@/utils/datacalls'
import { renderWithQueryClient } from '@/test-utils/renderWithQueryClient'
import ScoreDiffModal from './ScoreDiffModal'
import axiosInstance from '@/axiosConfig'
import type { ScoreDiffEntry, datacall } from '@/types'

jest.mock('@/axiosConfig', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}))

jest.mock('@/utils/notify', () => ({
  isAuthHandled: jest.fn(),
}))

const mockGet = axiosInstance.get as jest.Mock

// Each render gets its own QueryClient, so nothing carries between tests and
// the clock no longer needs winding past a module-level TTL.

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DATACALLS: datacall[] = [
  {
    datacallid: 5,
    datacall: 'FY2025',
    datecreated: '2025-01-01T00:00:00Z',
    deadline: '2099-12-31T00:00:00Z',
    fiscal_year: 2025,
    cadence: 'annual',
  },
  {
    datacallid: 4,
    datacall: 'FY2024',
    datecreated: '2024-01-01T00:00:00Z',
    deadline: '2020-12-31T00:00:00Z',
    fiscal_year: 2024,
    cadence: 'annual',
  },
  {
    datacallid: 3,
    datacall: 'FY2023',
    datecreated: '2023-01-01T00:00:00Z',
    deadline: '2020-12-31T00:00:00Z',
    fiscal_year: 2023,
    cadence: 'annual',
  },
]

const DIFF_ENTRY: ScoreDiffEntry = {
  fismasystemid: 1001,
  functionid: 10,
  root_functionid: 10,
  pillarid: 1,
  pillar: 'Identity',
  function: 'Authentication-Users',
  question: 'Does your org use MFA?',
  from: {
    scoreid: 1,
    functionoptionid: 1,
    optionname: 'Traditional',
    score: 1,
    notes: null,
  },
  to: {
    scoreid: 2,
    functionoptionid: 3,
    optionname: 'Advanced',
    score: 4,
    notes: 'Improved this cycle',
  },
  changed_at: '2025-01-15T10:30:00Z',
  changed_by: {
    userid: 'u1',
    name: 'Jane Smith',
    email: 'jane@example.com',
    role: 'ISSO',
  },
}

const DEVICES_ENTRY: ScoreDiffEntry = {
  fismasystemid: 1001,
  functionid: 20,
  root_functionid: 20,
  pillarid: 2,
  pillar: 'Devices',
  function: 'PolicyEnforcement',
  question: 'How do you manage devices?',
  from: {
    scoreid: 3,
    functionoptionid: 2,
    optionname: 'Managed',
    score: 3,
    notes: null,
  },
  to: {
    scoreid: 4,
    functionoptionid: 4,
    optionname: 'Optimal',
    score: 5,
    notes: null,
  },
}

const DEFAULT_PROPS = {
  open: true,
  onClose: jest.fn(),
  fismasystemid: 1001,
  systemName: 'Test System',
  systemAcronym: 'TS',
  selectedDataCallId: 5,
}

function setupMocks(diffEntries: ScoreDiffEntry[] = [DIFF_ENTRY]) {
  mockGet.mockImplementation((url: string) => {
    if (url === '/datacalls')
      return Promise.resolve({ data: { data: DATACALLS } })
    if (url.includes('/scores/diff'))
      return Promise.resolve({ data: { data: diffEntries } })
    return Promise.reject(new Error(`Unexpected URL: ${url}`))
  })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ScoreDiffModal', () => {
  it('does not render when open is false', () => {
    setupMocks()
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} open={false} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows system name and acronym in the title', () => {
    setupMocks()
    renderWithQueryClient(
      <ScoreDiffModal
        {...DEFAULT_PROPS}
        systemName="My System"
        systemAcronym="MS"
      />
    )
    // Modal header now uses an eyebrow ("MS - Compare") above the title
    // ("Compare datacalls - My System") via the shared ds/Modal shell.
    expect(
      screen.getByText(/Compare datacalls - My System/)
    ).toBeInTheDocument()
    expect(screen.getByText(/MS - Compare/)).toBeInTheDocument()
  })

  it('uses the extra-wide dialog size for the comparison table', () => {
    setupMocks()
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)

    expect(screen.getByRole('dialog')).toHaveStyle({ width: '1200px' })
  })

  it('shows a spinner and no pickers while datacalls are loading', () => {
    mockGet.mockReturnValue(new Promise(() => {}))
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    expect(screen.getByLabelText('Loading datacalls')).toBeInTheDocument()
    expect(screen.queryByLabelText('From datacall')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('To datacall')).not.toBeInTheDocument()
  })

  it('shows an error with a Retry button when the datacalls list fails to load', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls')
        return Promise.reject(new Error('Network error'))
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)

    expect(
      await screen.findByText("Couldn't load data calls.")
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading datacalls')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('From datacall')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('To datacall')).not.toBeInTheDocument()
  })

  it('reads the datacalls list again on Retry and shows the pickers when it loads', async () => {
    let fail = true
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls')
        return fail
          ? Promise.reject(new Error('Network error'))
          : Promise.resolve({ data: { data: DATACALLS } })
      if (url.includes('/scores/diff'))
        return Promise.resolve({ data: { data: [DIFF_ENTRY] } })
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    await screen.findByText("Couldn't load data calls.")
    const datacallCalls = () =>
      mockGet.mock.calls.filter(([u]: [string]) => u === '/datacalls').length
    expect(datacallCalls()).toBe(1)

    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByLabelText('From datacall')).toBeInTheDocument()
    expect(screen.getByLabelText('To datacall')).toBeInTheDocument()
    expect(datacallCalls()).toBe(2)
    expect(
      screen.queryByText("Couldn't load data calls.")
    ).not.toBeInTheDocument()
  })

  it('says there is nothing to compare when the datacalls list is empty', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls') return Promise.resolve({ data: { data: [] } })
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)

    expect(
      await screen.findByText('There are no data calls to compare yet.')
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading datacalls')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('From datacall')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('To datacall')).not.toBeInTheDocument()
    expect(
      screen.queryByText("Couldn't load data calls.")
    ).not.toBeInTheDocument()
  })

  it('keeps the pickers when a later read of the datacalls list fails', async () => {
    let fail = false
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls')
        return fail
          ? Promise.reject(new Error('Network error'))
          : Promise.resolve({ data: { data: DATACALLS } })
      if (url.includes('/scores/diff'))
        return Promise.resolve({ data: { data: [DIFF_ENTRY] } })
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
    const client = createTestQueryClient()
    render(
      <QueryClientProvider client={client}>
        <ScoreDiffModal {...DEFAULT_PROPS} />
      </QueryClientProvider>
    )
    await screen.findByLabelText('From datacall')

    fail = true
    await act(async () => {
      await client.refetchQueries({ queryKey: queryKeys.datacalls.list() })
    })

    // Make sure the re-read really failed, so the checks below mean something.
    expect(client.getQueryState(queryKeys.datacalls.list())?.status).toBe(
      'error'
    )
    expect(screen.getByLabelText('From datacall')).toHaveValue('FY2024')
    expect(screen.getByLabelText('To datacall')).toHaveValue('FY2025')
    expect(
      screen.queryByText("Couldn't load data calls.")
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Retry' })
    ).not.toBeInTheDocument()
  })

  // First read fails, then every later read of the list waits on a promise
  // the test settles by hand, so the in-flight state can be checked.
  function setupHangingRetry() {
    let first = true
    let settle: {
      resolve: (value: unknown) => void
      reject: (reason: unknown) => void
    } | null = null
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls') {
        if (first) {
          first = false
          return Promise.reject(new Error('Network error'))
        }
        return new Promise((resolve, reject) => {
          settle = { resolve, reject }
        })
      }
      if (url.includes('/scores/diff'))
        return Promise.resolve({ data: { data: [DIFF_ENTRY] } })
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
    return {
      resolve: (value: unknown) => settle?.resolve(value),
      reject: (reason: unknown) => settle?.reject(reason),
    }
  }

  it('shows the spinner while a retry is in flight and the alert again when it fails', async () => {
    const pending = setupHangingRetry()
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    await screen.findByText("Couldn't load data calls.")

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    // With no list loaded yet, the retry puts the read back to pending, so
    // the dialog shows the loading spinner rather than the alert.
    expect(
      await screen.findByLabelText('Loading datacalls')
    ).toBeInTheDocument()
    expect(
      screen.queryByText("Couldn't load data calls.")
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Retry' })
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('From datacall')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('To datacall')).not.toBeInTheDocument()

    await act(async () => {
      pending.reject(new Error('Network error'))
    })

    expect(
      await screen.findByText("Couldn't load data calls.")
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled()
    expect(screen.queryByLabelText('Loading datacalls')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('From datacall')).not.toBeInTheDocument()
  })

  it('shows the pickers when a hanging retry finally succeeds', async () => {
    const pending = setupHangingRetry()
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    await screen.findByText("Couldn't load data calls.")

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByLabelText('Loading datacalls')

    await act(async () => {
      pending.resolve({ data: { data: DATACALLS } })
    })

    expect(await screen.findByLabelText('From datacall')).toHaveValue('FY2024')
    expect(screen.getByLabelText('To datacall')).toHaveValue('FY2025')
    expect(screen.queryByLabelText('Loading datacalls')).not.toBeInTheDocument()
    expect(
      screen.queryByText("Couldn't load data calls.")
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Retry' })
    ).not.toBeInTheDocument()
  })

  it('keeps the empty message when a later read of an empty list fails', async () => {
    let fail = false
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls')
        return fail
          ? Promise.reject(new Error('Network error'))
          : Promise.resolve({ data: { data: [] } })
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
    const client = createTestQueryClient()
    render(
      <QueryClientProvider client={client}>
        <ScoreDiffModal {...DEFAULT_PROPS} />
      </QueryClientProvider>
    )
    await screen.findByText('There are no data calls to compare yet.')

    fail = true
    await act(async () => {
      await client.refetchQueries({ queryKey: queryKeys.datacalls.list() })
    })

    // Make sure the re-read really failed, so the checks below mean something.
    expect(client.getQueryState(queryKeys.datacalls.list())?.status).toBe(
      'error'
    )
    expect(
      screen.getByText('There are no data calls to compare yet.')
    ).toBeInTheDocument()
    expect(
      screen.queryByText("Couldn't load data calls.")
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Retry/ })
    ).not.toBeInTheDocument()
  })

  it('sets To to selectedDataCallId and From to the prior datacall', async () => {
    setupMocks()
    renderWithQueryClient(
      <ScoreDiffModal {...DEFAULT_PROPS} selectedDataCallId={5} />
    )
    expect(await screen.findByLabelText('To datacall')).toHaveValue('FY2025')
    expect(screen.getByLabelText('From datacall')).toHaveValue('FY2024')
  })

  // #393 regression: a re-imported historical call can carry a higher
  // datacallid than the real current call, so "latest" must follow the
  // furthest-out deadline, not the id.
  it('treats the furthest-out deadline as latest even when another call has a higher datacallid', async () => {
    const OUT_OF_ORDER: datacall[] = [
      // highest id but an already-passed deadline (the historical hijacker)
      {
        datacallid: 7,
        datacall: 'FY23 ZTM',
        datecreated: '2026-01-01T00:00:00Z',
        deadline: '2023-06-30T00:00:00Z',
        fiscal_year: 2023,
        cadence: 'annual',
      },
      // lower id but the furthest-out deadline (the real current call)
      {
        datacallid: 6,
        datacall: 'FY2025 Q3',
        datecreated: '2025-01-01T00:00:00Z',
        deadline: '2099-09-30T00:00:00Z',
        fiscal_year: 2025,
        cadence: 'quarterly',
      },
      {
        datacallid: 2,
        datacall: 'FY2022',
        datecreated: '2022-01-01T00:00:00Z',
        deadline: '2022-12-31T00:00:00Z',
        fiscal_year: 2022,
        cadence: 'annual',
      },
    ]
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls')
        return Promise.resolve({ data: { data: OUT_OF_ORDER } })
      if (url.includes('/scores/diff'))
        return Promise.resolve({ data: { data: [] } })
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
    renderWithQueryClient(
      <ScoreDiffModal {...DEFAULT_PROPS} selectedDataCallId={undefined} />
    )
    // To defaults to the max-deadline call (FY2025 Q3), not the higher-id FY23 ZTM.
    expect(await screen.findByLabelText('To datacall')).toHaveValue('FY2025 Q3')
    // From is the next-older call by deadline (FY23 ZTM), not by id.
    expect(screen.getByLabelText('From datacall')).toHaveValue('FY23 ZTM')
  })

  it('fetches the diff with the correct query params', async () => {
    setupMocks()
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith(
        '/scores/diff?from=4&to=5&fismasystemid=1001',
        expect.objectContaining({ signal: expect.anything() })
      )
    )
  })

  it('shows empty-state message when diff returns no entries', async () => {
    setupMocks([])
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    expect(
      await screen.findByText('No changes between these two datacalls.')
    ).toBeInTheDocument()
  })

  it('shows an error alert when the diff fetch fails', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls')
        return Promise.resolve({ data: { data: DATACALLS } })
      return Promise.reject(new Error('Network error'))
    })
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    expect(
      await screen.findByText('Failed to load diff. Please try again.')
    ).toBeInTheDocument()
  })

  it('renders function, question, both answer sides, and attribution', async () => {
    setupMocks()
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    await screen.findByText('Authentication-Users')
    expect(screen.getByText('Does your org use MFA?')).toBeInTheDocument()
    expect(screen.getByText('Traditional')).toBeInTheDocument()
    expect(screen.getByText('score 1/5')).toBeInTheDocument()
    expect(screen.getByText('Advanced')).toBeInTheDocument()
    expect(screen.getByText('score 4/5')).toBeInTheDocument()
    expect(screen.getByText('Jane Smith (ISSO)')).toBeInTheDocument()
    expect(screen.getByText(/Jan 15, 2025/)).toBeInTheDocument()
  })

  it('shows notes when present and hides them when null', async () => {
    setupMocks()
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    // to.notes = 'Improved this cycle', from.notes = null → only one notes line
    expect(await screen.findByText('Improved this cycle')).toBeInTheDocument()
  })

  it('renders "No answer" for a null side', async () => {
    setupMocks([{ ...DIFF_ENTRY, from: null }])
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    expect(await screen.findAllByText('No answer')).toHaveLength(1)
  })

  it('groups rows by their own pillar in the order the API serves them', async () => {
    setupMocks([DIFF_ENTRY, DEVICES_ENTRY])
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    const identityEl = await screen.findByText('Identity')
    const devicesEl = screen.getByText('Devices')
    expect(
      identityEl.compareDocumentPosition(devicesEl) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    // Grouping needs no questions list, which would be the newest version's.
    expect(
      mockGet.mock.calls.some(([u]: [string]) => u.includes('/questions'))
    ).toBe(false)
  })

  it('puts a row without a pillar under Other', async () => {
    setupMocks([{ ...DIFF_ENTRY, pillarid: null, pillar: null }])
    renderWithQueryClient(<ScoreDiffModal {...DEFAULT_PROPS} />)
    expect(await screen.findByText('Other')).toBeInTheDocument()
  })

  it('calls onClose when either close control is clicked', () => {
    setupMocks()
    const onClose = jest.fn()
    renderWithQueryClient(
      <ScoreDiffModal {...DEFAULT_PROPS} onClose={onClose} />
    )
    // ds/Modal renders two close affordances both named "Close":
    // the X icon button in the header and the footer button.
    const closeButtons = screen.getAllByRole('button', { name: 'Close' })
    expect(closeButtons).toHaveLength(2)
    fireEvent.click(closeButtons[0])
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(closeButtons[1])
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  // The modal offers no retry control, so if a failed diff survived a reopen
  // a transient network blip would stick until the pickers changed.
  it('retries a failed diff when the modal is reopened', async () => {
    let fail = true
    mockGet.mockImplementation((url: string) => {
      if (url === '/datacalls')
        return Promise.resolve({ data: { data: DATACALLS } })
      if (url.includes('/scores/diff'))
        return fail
          ? Promise.reject(new Error('Network error'))
          : Promise.resolve({ data: { data: [DIFF_ENTRY] } })
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })
    const { rerender } = renderWithQueryClient(
      <ScoreDiffModal {...DEFAULT_PROPS} />
    )
    await screen.findByText('Failed to load diff. Please try again.')

    fail = false
    rerender(<ScoreDiffModal {...DEFAULT_PROPS} open={false} />)
    rerender(<ScoreDiffModal {...DEFAULT_PROPS} open={true} />)

    expect(
      await screen.findByText('Does your org use MFA?')
    ).toBeInTheDocument()
  })

  // The layout reads this same list for the whole session, so the modal's
  // read is a cache hit and the entry never loses its observer. That is what
  // makes deleting the module-level cache safe: it was standing in for a
  // shared cache the app now has.
  it('leans on the layout observer rather than refetching the list', async () => {
    setupMocks()
    const client = createTestQueryClient()
    // The layout reads the list for the whole session; the modal comes and
    // goes beneath it.
    const Harness = ({ withModal }: { withModal: boolean }) => {
      useDatacalls({ enabled: true })
      return withModal ? <ScoreDiffModal {...DEFAULT_PROPS} /> : null
    }
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <Harness withModal />
      </QueryClientProvider>
    )
    await screen.findByText('Does your org use MFA?')
    const datacallCalls = () =>
      mockGet.mock.calls.filter(([u]: [string]) => u === '/datacalls').length
    expect(datacallCalls()).toBe(1)

    rerender(
      <QueryClientProvider client={client}>
        <Harness withModal={false} />
      </QueryClientProvider>
    )

    // The point: with the modal gone the entry still has a watcher, so its
    // collection clock never starts. That is what replaces the module-level
    // cache this migration deleted.
    const entry = client
      .getQueryCache()
      .find({ queryKey: queryKeys.datacalls.list() })
    expect(entry?.getObserversCount()).toBeGreaterThan(0)

    rerender(
      <QueryClientProvider client={client}>
        <Harness withModal />
      </QueryClientProvider>
    )
    await screen.findByText('Does your org use MFA?')
    expect(datacallCalls()).toBe(1)
  })

  // Both callers keep this dialog mounted and only toggle `open`. An ungated
  // query stays an observer after close, so an answer write elsewhere would
  // refetch a diff nobody is looking at. The write still marks the entry
  // stale, so the next opening has to read the server again.
  it('ignores an answer write while closed and refetches on reopen', async () => {
    setupMocks()
    const client = createTestQueryClient()
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <ScoreDiffModal {...DEFAULT_PROPS} />
      </QueryClientProvider>
    )
    await screen.findByText('Does your org use MFA?')
    const diffCalls = () =>
      mockGet.mock.calls.filter(([u]: [string]) => u.includes('/scores/diff'))
        .length
    expect(diffCalls()).toBe(1)

    rerender(
      <QueryClientProvider client={client}>
        <ScoreDiffModal {...DEFAULT_PROPS} open={false} />
      </QueryClientProvider>
    )
    // What an answer write does. A closed modal must not answer it.
    await act(async () => {
      await client.invalidateQueries({ queryKey: queryKeys.scores.all })
    })

    expect(diffCalls()).toBe(1)

    rerender(
      <QueryClientProvider client={client}>
        <ScoreDiffModal {...DEFAULT_PROPS} open={true} />
      </QueryClientProvider>
    )
    await waitFor(() => expect(diffCalls()).toBe(2))
  })

  // Reopening used to refetch because a counter forced the effect to re-run.
  // Now the query re-enables on open, and inside the stale window that is a
  // cache hit. A reopen after the window refetches.
  it('serves the cached diff when the modal is reopened', async () => {
    setupMocks()
    const { rerender } = renderWithQueryClient(
      <ScoreDiffModal {...DEFAULT_PROPS} />
    )
    const diffCalls = () =>
      mockGet.mock.calls.filter(([u]: [string]) => u.includes('/scores/diff'))
        .length
    await waitFor(() => expect(diffCalls()).toBe(1))

    rerender(<ScoreDiffModal {...DEFAULT_PROPS} open={false} />)
    rerender(<ScoreDiffModal {...DEFAULT_PROPS} open={true} />)

    await screen.findByText('Does your org use MFA?')
    expect(diffCalls()).toBe(1)
  })
})

// Home's Export CSV button hands its work to useExportSystemAnswers, the one
// mutation both dashboards share. Home.test.tsx runs the real hook over a
// stubbed download; here the hook itself is stubbed, so these tests pin the
// hand-off: what the button asks the hook for, and that it follows the hook's
// pending flag rather than keeping its own.

// axiosConfig reads import.meta.env at module load and throws under @swc/jest.
jest.mock('@/axiosConfig', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}))

const mockMutate = jest.fn()
let mockPending = false
jest.mock('@/hooks/useExportSystemAnswers', () => ({
  useExportSystemAnswers: () => ({
    mutate: mockMutate,
    isPending: mockPending,
  }),
}))

// Only reachable if the button skips the hook and calls the export itself.
const mockDirectExport = jest.fn()
jest.mock('@/utils/exportSystems', () => ({
  ...jest.requireActual('@/utils/exportSystems'),
  exportSystemAnswers: (...args: unknown[]) => mockDirectExport(...args),
}))

let mockCtx: Record<string, unknown>
jest.mock('../Title/Context', () => ({
  useContextProp: () => mockCtx,
}))

// The table stub keeps the selection callback so a test can select rows.
let tableProps: Record<string, unknown> = {}
jest.mock('../FismaTable/FismaTable', () => (props: object) => {
  tableProps = props as Record<string, unknown>
  return null
})
jest.mock(
  '@/components/DatacallContextCard/DatacallContextCard',
  () => () => null
)
jest.mock('../MySystems/MySystemsBand', () => () => null)
jest.mock('../EditSystemModal/EditSystemModal', () => () => null)

import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Home from './Home'
import { renderWithProviders } from '@/test-utils/renderWithProviders'
import axiosInstance from '@/axiosConfig'
import type { userData } from '@/types'

beforeEach(() => {
  // Empty score, progress and OpDiv responses are enough for the dashboard to
  // leave its loading state and render the header.
  ;(axiosInstance.get as jest.Mock).mockResolvedValue({ data: { data: [] } })
  mockMutate.mockReset()
  mockDirectExport.mockReset().mockResolvedValue(undefined)
  mockPending = false
  tableProps = {}
  mockCtx = {
    latestDataCallId: 5,
    selectedDatacall: null,
    datacalls: [
      {
        datacallid: 5,
        datacall: 'FY26 ZTM',
        datecreated: '2025-10-01T00:00:00Z',
        deadline: '2099-12-31T23:59:59Z',
        fiscal_year: 2026,
        cadence: 'annual',
      },
    ],
    datacallsLoaded: true,
    activeDatacallIds: [5],
    fismaSystems: [],
    userInfo: {
      userid: '1',
      email: 'grand.moff@deathstar.empire',
      fullname: 'Grand Moff Tarkin',
      role: 'OWNER',
    } as userData,
    datacenterEnvironments: [],
  }
})

it('asks the shared export hook for the whole active call when nothing is selected', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Home />)

  await user.click(await screen.findByRole('button', { name: 'Export CSV' }))

  expect(mockMutate).toHaveBeenCalledTimes(1)
  expect(mockMutate).toHaveBeenCalledWith({
    datacallId: 5,
    fsids: undefined,
  })
  expect(mockDirectExport).not.toHaveBeenCalled()
})

it('asks the shared export hook for just the selected systems', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Home />)
  await screen.findByRole('button', { name: 'Export CSV' })

  act(() => {
    ;(tableProps.onSelectionChange as (rows: number[]) => void)([1, 2])
  })
  await user.click(screen.getByRole('button', { name: 'Export CSV (2)' }))

  expect(mockMutate).toHaveBeenCalledTimes(1)
  expect(mockMutate).toHaveBeenCalledWith({ datacallId: 5, fsids: [1, 2] })
  expect(mockDirectExport).not.toHaveBeenCalled()
})

it('stays disabled while the hook reports an export in flight', async () => {
  mockPending = true
  renderWithProviders(<Home />)

  expect(
    await screen.findByRole('button', { name: 'Export CSV' })
  ).toBeDisabled()
})

// The Export button hands its work to useExportSystemAnswers, the one
// mutation both dashboards share. The hook is stubbed here so these tests
// pin that hand-off: what the button asks the hook for, and that it follows
// the hook's pending flag rather than keeping its own. The download itself
// and the failure toast are covered in the hook's own suite.

// axiosConfig reads import.meta.env at module load and throws under @swc/jest.
jest.mock('@/axiosConfig', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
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
jest.mock('@/views/Title/Context', () => ({
  useContextProp: () => mockCtx,
}))

// The modals are out of scope and pull in their own data reads.
jest.mock('@/views/EditSystemModal/EditSystemModal', () => () => null)
jest.mock('./EditOpDivModal', () => () => null)

import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OpDivHeaderActions from './OpDivHeaderActions'
import { makeSystem } from '../testFixtures'
import { renderWithProviders } from '@/test-utils/renderWithProviders'
import type { DashboardMaps } from '@/views/Home/aggregateScores'
import type { OpDiv, userData } from '@/types'

const EMPIRE: OpDiv = {
  opdiv_id: 15,
  code: 'EMPIRE',
  name: 'Galactic Empire',
  is_parent: false,
  active: true,
  system_delegate_enabled: true,
}

const SYSTEMS = [
  makeSystem({ fismasystemid: 1, fismaname: 'Death Star', opdiv_id: 15 }),
  makeSystem({ fismasystemid: 2, fismaname: 'Executor', opdiv_id: 15 }),
]

// Both systems answered call 104, so the button exports straight away
// instead of offering a choice of calls.
const MAPS: DashboardMaps = {
  scoreMap: {},
  progressMap: {},
  systemCallMap: { 1: [104], 2: [104] },
  chosenCallMap: { 1: 104, 2: 104 },
}

const exportButton = () => screen.getByRole('button', { name: /^export$/i })

beforeEach(() => {
  mockMutate.mockReset()
  mockDirectExport.mockReset().mockResolvedValue(undefined)
  mockPending = false
  mockCtx = {
    userInfo: {
      userid: '1',
      email: 'grand.moff@deathstar.empire',
      fullname: 'Grand Moff Tarkin',
      role: 'OWNER',
    } as userData,
    latestDataCallId: 104,
    selectedDatacall: null,
    datacalls: [
      {
        datacallid: 104,
        datacall: 'FY26 ZTM',
        datecreated: '2025-10-01T00:00:00Z',
        deadline: '2099-12-31T23:59:59Z',
      },
    ],
    datacenterEnvironments: [],
    opdivs: [EMPIRE],
    fismaSystems: SYSTEMS,
  }
})

const renderActions = () =>
  renderWithProviders(
    <OpDivHeaderActions opdiv={EMPIRE} systems={SYSTEMS} maps={MAPS} />
  )

it("asks the shared export hook for the call and the OpDiv's systems", async () => {
  const user = userEvent.setup()
  renderActions()

  await user.click(exportButton())

  expect(mockMutate).toHaveBeenCalledTimes(1)
  expect(mockMutate).toHaveBeenCalledWith({ datacallId: 104, fsids: [1, 2] })
  expect(mockDirectExport).not.toHaveBeenCalled()
})

it('stays disabled while the hook reports an export in flight', () => {
  mockPending = true
  renderActions()

  expect(screen.getByRole('button', { name: /^exporting/i })).toBeDisabled()
})

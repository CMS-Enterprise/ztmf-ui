// The System Detail score hero reads the system's aggregates. That read has
// to wait for the system lookup: a system outside the caller's scope answers
// 403 on /scores/aggregate too, and the interceptor's permission snackbar
// would then sit on top of the page's own not-found state. The read also
// shares its cache entry with Pillar Scores, so moving between the two pages
// should not go back to the network.

// axiosConfig reads import.meta.env at module load and throws under @swc/jest.
// Swap in a bare axios instance the MockAdapter can drive.
jest.mock('@/axiosConfig', () => {
  const axios = require('axios').default
  return { __esModule: true, default: axios.create({ baseURL: '/api/v1/' }) }
})
jest.mock('@/utils/notify', () => {
  const actual = jest.requireActual('@/utils/notify')
  return { ...actual, notify: jest.fn() }
})

let mockCtx: Record<string, unknown>
jest.mock('../Title/Context', () => ({
  useContextProp: () => mockCtx,
}))

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import MockAdapter from 'axios-mock-adapter'
import SystemDetailPage from './SystemDetailPage'
import PillarScoresPage from '../PillarScoresPage/PillarScoresPage'
import axiosInstance from '@/axiosConfig'
import { apiPaths } from '@/api/keys'
import { renderWithProviders } from '@/test-utils/renderWithProviders'
import type { FismaSystemType, userData } from '@/types'

const mock = new MockAdapter(axiosInstance)

const SYSTEM = {
  fismasystemid: 42,
  fismaname: 'Super Star Destroyer Executor Command Systems',
  fismaacronym: 'SSD-EX',
  fismauid: 'UID-42',
  component: 'CMS',
  datacenterenvironment: 'CMS-Cloud-AWS',
  issoemail: 'admiral.piett@executor.empire',
  datacallcontact: 'captain.needa@executor.empire',
  opdiv_id: 1,
  decommissioned: false,
  // Enrichment and the delegates roster stay off, so the reads that matter
  // here are the lookup and the scores.
  sdl_sync_enabled: false,
  isso_name: 'Conan Antonio Motti',
} as unknown as FismaSystemType

const DATACALL = {
  datacallid: 5,
  datacall: 'FY26 ZTM',
  datecreated: '2025-10-01T00:00:00Z',
  deadline: '2099-12-31T23:59:59Z',
}

const scoreRequests = () =>
  mock.history.get.filter((r) => r.url?.startsWith('/scores/aggregate'))

function renderAt(path: string, systems: FismaSystemType[]) {
  mockCtx = {
    fismaSystems: systems,
    fismaSystemsLoaded: true,
    userInfo: {
      userid: '1',
      email: 'grand.moff@deathstar.empire',
      fullname: 'Grand Moff Tarkin',
      role: 'OWNER',
    } as userData,
    datacenterEnvironments: [],
    datacalls: [DATACALL],
    selectedDatacall: DATACALL,
    latestDataCallId: 5,
    activeDatacallIds: [5],
    opdivs: [],
    showDecommissioned: false,
  }
  return renderWithProviders(
    <Routes>
      <Route path="/systems/:fismasystemid" element={<SystemDetailPage />} />
      <Route
        path="/systems/:fismasystemid/pillar-scores"
        element={<PillarScoresPage />}
      />
    </Routes>,
    { initialEntries: [path] }
  )
}

beforeEach(() => {
  mock.reset()
  mock.resetHistory()
  // Anything not named below answers with an empty list.
  mock.onAny().reply(200, { data: [] })
})

it.each([403, 404])(
  'does not request scores for a system the lookup answers %s for',
  async (status) => {
    mock.reset()
    mock.onGet(apiPaths.fismaSystems.detail(42)).reply(status)
    mock.onAny().reply(200, { data: [] })

    // Not in the shared list, so the page has to look it up by id.
    renderAt('/systems/42', [])

    expect(await screen.findByText('System not found')).toBeInTheDocument()
    expect(
      mock.history.get.some((r) => r.url === apiPaths.fismaSystems.detail(42))
    ).toBe(true)
    expect(scoreRequests()).toHaveLength(0)
  }
)

it('requests scores once the system resolves', async () => {
  renderAt('/systems/42', [SYSTEM])

  await screen.findByText('System identity')
  await waitFor(() => expect(scoreRequests()).toHaveLength(1))
  expect(scoreRequests()[0].url).toBe(apiPaths.scores.aggregateBySystem(42))
})

it('reads the scores from the cache when moving on to Pillar Scores', async () => {
  const user = userEvent.setup()
  renderAt('/systems/42', [SYSTEM])
  await screen.findByText('System identity')
  await waitFor(() => expect(scoreRequests()).toHaveLength(1))

  await user.click(screen.getByRole('link', { name: 'Pillar scores' }))

  expect(
    await screen.findByRole('link', { name: 'System Info' })
  ).toBeInTheDocument()
  // The scores block only replaces its spinner once the page has the data.
  // From the cache that is right away; from the network it waits on a
  // response, and the request is in the history before that response lands.
  // So once this text shows, a second request would already be counted.
  expect(await screen.findByText('No score data available')).toBeInTheDocument()
  expect(scoreRequests()).toHaveLength(1)
})

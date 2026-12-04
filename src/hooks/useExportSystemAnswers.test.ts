// The download itself is covered in exportSystems.test.ts. This suite covers
// what the hook adds on top: passing the variables through, the pending flag,
// and the failure toast.
jest.mock('@/utils/exportSystems', () => ({
  __esModule: true,
  exportSystemAnswers: jest.fn(),
}))

jest.mock('@/utils/notify', () => ({
  ...jest.requireActual('@/utils/notify'),
  notify: jest.fn(),
}))

import { act, renderHook, waitFor } from '@testing-library/react'
import { createTestQueryClient } from '@/test-utils/createTestQueryClient'
import { queryWrapper } from '@/test-utils/queryWrapper'
import { ERROR_MESSAGES } from '@/constants'
import { exportSystemAnswers } from '@/utils/exportSystems'
import { markAuthHandled, notify } from '@/utils/notify'
import { useExportSystemAnswers } from './useExportSystemAnswers'

const mockExport = exportSystemAnswers as jest.Mock
const mockNotify = notify as jest.Mock

function renderExportHook() {
  return renderHook(() => useExportSystemAnswers(), {
    wrapper: queryWrapper(createTestQueryClient()),
  })
}

beforeEach(() => {
  mockExport.mockReset()
  mockNotify.mockReset()
})

it('exports the given data call scoped to the given systems', async () => {
  mockExport.mockResolvedValue(undefined)
  const { result } = renderExportHook()

  act(() => {
    result.current.mutate({ datacallId: 1977, fsids: [4, 5] })
  })

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(mockExport).toHaveBeenCalledTimes(1)
  expect(mockExport).toHaveBeenCalledWith(1977, [4, 5])
})

it('exports the whole data call when no systems are given', async () => {
  mockExport.mockResolvedValue(undefined)
  const { result } = renderExportHook()

  act(() => {
    result.current.mutate({ datacallId: 1977 })
  })

  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(mockExport).toHaveBeenCalledWith(1977, undefined)
})

// Both export buttons disable themselves on this flag, so it has to cover the
// whole download and clear once it settles.
it('reports isPending while the export runs', async () => {
  let finish: () => void = () => {}
  mockExport.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve
    })
  )
  const { result } = renderExportHook()
  expect(result.current.isPending).toBe(false)

  act(() => {
    result.current.mutate({ datacallId: 1977, fsids: [4] })
  })
  await waitFor(() => expect(result.current.isPending).toBe(true))

  await act(async () => {
    finish()
  })
  await waitFor(() => expect(result.current.isPending).toBe(false))
  expect(mockNotify).not.toHaveBeenCalled()
})

it('shows the try-again toast when the export fails', async () => {
  mockExport.mockRejectedValue(new Error('Hyperdrive motivator damaged'))
  const { result } = renderExportHook()

  act(() => {
    result.current.mutate({ datacallId: 1977, fsids: [4] })
  })

  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(mockNotify).toHaveBeenCalledTimes(1)
  expect(mockNotify).toHaveBeenCalledWith(ERROR_MESSAGES.tryAgain, 'warning', {
    autoHideDuration: 4000,
  })
  expect(result.current.isPending).toBe(false)
})

// The interceptor has already shown its own message or sent the user to
// sign in, so a second toast would double-report the same failure.
it('stays quiet when the auth interceptor already handled the error', async () => {
  mockExport.mockRejectedValue(markAuthHandled(new Error('Forbidden')))
  const { result } = renderExportHook()

  act(() => {
    result.current.mutate({ datacallId: 1977, fsids: [4] })
  })

  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(mockNotify).not.toHaveBeenCalled()
})

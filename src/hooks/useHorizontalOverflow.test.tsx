import { act, fireEvent, render, screen } from '@testing-library/react'
import useHorizontalOverflow, { hasMoreToRight } from './useHorizontalOverflow'

describe('hasMoreToRight', () => {
  it('is true when content runs past the right edge', () => {
    expect(
      hasMoreToRight({ scrollLeft: 0, clientWidth: 400, scrollWidth: 1000 })
    ).toBe(true)
  })

  it('is false when scrolled all the way right', () => {
    expect(
      hasMoreToRight({ scrollLeft: 600, clientWidth: 400, scrollWidth: 1000 })
    ).toBe(false)
  })

  it('ignores a one pixel shortfall left by rounding', () => {
    expect(
      hasMoreToRight({ scrollLeft: 599, clientWidth: 400, scrollWidth: 1000 })
    ).toBe(false)
    // Two pixels short is real content, not rounding.
    expect(
      hasMoreToRight({ scrollLeft: 598, clientWidth: 400, scrollWidth: 1000 })
    ).toBe(true)
  })

  it('is false when the content fits', () => {
    expect(
      hasMoreToRight({ scrollLeft: 0, clientWidth: 400, scrollWidth: 400 })
    ).toBe(false)
  })
})

type Box = { scrollLeft: number; clientWidth: number; scrollWidth: number }

// jsdom does no layout, so every size reads as 0. Pin the values the hook
// reads on the element itself.
function setBox(el: HTMLElement, box: Box) {
  for (const [key, value] of Object.entries(box)) {
    Object.defineProperty(el, key, { configurable: true, value })
  }
}

function Probe({ showInner = true }: { showInner?: boolean }) {
  const [ref, moreRight] = useHorizontalOverflow('.scroller')
  return (
    <div ref={ref} data-testid="container">
      {showInner && <div className="scroller" data-testid="inner" />}
      <span data-testid="result">{String(moreRight)}</span>
    </div>
  )
}

// Same as Probe, plus a second scrolling element that does not match the
// selector, such as a scrollable cell or panel inside the grid.
function ProbeWithOther() {
  const [ref] = useHorizontalOverflow('.scroller')
  return (
    <div ref={ref} data-testid="container">
      <div className="scroller" data-testid="inner" />
      <div className="other" data-testid="other" />
    </div>
  )
}

// Same as Probe, but measures with a custom check instead of the default.
function ProbeWithCheck({
  isHidden,
}: {
  isHidden: (box: HTMLElement, container: HTMLElement) => boolean
}) {
  const [ref, moreRight] = useHorizontalOverflow('.scroller', isHidden)
  return (
    <div ref={ref} data-testid="container">
      <div className="scroller" data-testid="inner" />
      <span data-testid="result">{String(moreRight)}</span>
    </div>
  )
}

const result = () => screen.getByTestId('result').textContent

// Lets queued observer callbacks run, then fires the pending animation frame
// where the hook does its measuring.
async function flushFrame() {
  await act(async () => {
    await Promise.resolve()
    jest.advanceTimersByTime(20)
  })
}

const overflowing: Box = { scrollLeft: 0, clientWidth: 400, scrollWidth: 1000 }
const fitting: Box = { scrollLeft: 0, clientWidth: 400, scrollWidth: 400 }

describe('useHorizontalOverflow', () => {
  const realResizeObserver = global.ResizeObserver
  let resizeInstances: { observe: jest.Mock; disconnect: jest.Mock }[]

  beforeEach(() => {
    jest.useFakeTimers()
    resizeInstances = []
    // Record each observer so the tests can check what the hook watched and
    // that it let go on unmount.
    global.ResizeObserver = class {
      observe = jest.fn()
      unobserve = jest.fn()
      disconnect = jest.fn()
      constructor() {
        resizeInstances.push(this)
      }
    } as unknown as typeof ResizeObserver
  })

  afterEach(() => {
    jest.useRealTimers()
    global.ResizeObserver = realResizeObserver
    jest.restoreAllMocks()
  })

  // Sizes have to be in place before the first frame fires, so render, pin
  // the sizes, then flush.
  async function renderWith(box: Box) {
    const utils = render(<Probe />)
    setBox(screen.getByTestId('inner'), box)
    await flushFrame()
    return utils
  }

  it('reports overflow on the first measure', async () => {
    await renderWith(overflowing)
    expect(result()).toBe('true')
  })

  it('reports no overflow when the content fits', async () => {
    await renderWith(fitting)
    expect(result()).toBe('false')
  })

  it('waits for an animation frame before measuring', () => {
    render(<Probe />)
    setBox(screen.getByTestId('inner'), overflowing)
    expect(result()).toBe('false')
  })

  it('updates when the inner element scrolls to the end', async () => {
    await renderWith(overflowing)
    expect(result()).toBe('true')

    const inner = screen.getByTestId('inner')
    setBox(inner, { ...overflowing, scrollLeft: 600 })
    // Scroll events do not bubble, so this only reaches the hook if it
    // listens on the container in the capture phase.
    fireEvent.scroll(inner)
    await flushFrame()

    expect(result()).toBe('false')
  })

  it('sets --scroll-left on the container as soon as the inner element scrolls', async () => {
    await renderWith(overflowing)
    const container = screen.getByTestId('container')
    const inner = screen.getByTestId('inner')

    setBox(inner, { ...overflowing, scrollLeft: 120 })
    fireEvent.scroll(inner)

    // No frame has run yet, so the value must have been written inside the
    // scroll listener itself.
    expect(container.style.getPropertyValue('--scroll-left')).toBe('120px')
  })

  it('ignores scrolls from other elements inside the container', async () => {
    render(<ProbeWithOther />)
    setBox(screen.getByTestId('inner'), overflowing)
    await flushFrame()
    const container = screen.getByTestId('container')
    const inner = screen.getByTestId('inner')
    const other = screen.getByTestId('other')

    // Even with the inner element scrolled, a scroll that started somewhere
    // else should not write the variable.
    setBox(inner, { ...overflowing, scrollLeft: 120 })
    setBox(other, { ...overflowing, scrollLeft: 300 })
    fireEvent.scroll(other)
    expect(container.style.getPropertyValue('--scroll-left')).toBe('')

    // Once set by the inner element, a later scroll elsewhere leaves it alone.
    fireEvent.scroll(inner)
    expect(container.style.getPropertyValue('--scroll-left')).toBe('120px')
    setBox(inner, { ...overflowing, scrollLeft: 200 })
    fireEvent.scroll(other)
    expect(container.style.getPropertyValue('--scroll-left')).toBe('120px')
  })

  it('uses a custom check, passing it the inner element and the container', async () => {
    const isHidden = jest.fn(() => true)
    render(<ProbeWithCheck isHidden={isHidden} />)
    // The sizes say everything fits, so only the custom check can make the
    // result true.
    setBox(screen.getByTestId('inner'), fitting)
    await flushFrame()

    expect(result()).toBe('true')
    expect(isHidden).toHaveBeenCalledWith(
      screen.getByTestId('inner'),
      screen.getByTestId('container')
    )
  })

  it('reports false when nothing matches the selector', async () => {
    render(<Probe showInner={false} />)
    await flushFrame()
    expect(result()).toBe('false')
  })

  it('picks up an inner element that mounts later', async () => {
    const { rerender } = render(<Probe showInner={false} />)
    await flushFrame()
    expect(result()).toBe('false')

    // Nothing else triggers a measure here, so only the mutation observer
    // can notice the new element.
    rerender(<Probe showInner />)
    setBox(screen.getByTestId('inner'), overflowing)
    await flushFrame()

    expect(result()).toBe('true')
  })

  it('watches the container for resizes', async () => {
    await renderWith(fitting)
    expect(resizeInstances).toHaveLength(1)
    expect(resizeInstances[0].observe).toHaveBeenCalledWith(
      screen.getByTestId('container')
    )
  })

  it('removes its listener and observers on unmount', async () => {
    const mutationDisconnect = jest.spyOn(
      MutationObserver.prototype,
      'disconnect'
    )
    const cancelFrame = jest.spyOn(window, 'cancelAnimationFrame')
    const { unmount } = await renderWith(overflowing)
    const container = screen.getByTestId('container')
    const removeListener = jest.spyOn(container, 'removeEventListener')
    cancelFrame.mockClear()

    unmount()

    expect(removeListener).toHaveBeenCalledWith(
      'scroll',
      expect.any(Function),
      true
    )
    // The removed function has to be the one that was added. If it were
    // not, a scroll after unmount would still reach the hook and write the
    // CSS variable.
    const inner = container.querySelector<HTMLElement>('.scroller')!
    setBox(inner, { ...overflowing, scrollLeft: 120 })
    fireEvent.scroll(inner)
    expect(container.style.getPropertyValue('--scroll-left')).toBe('')
    expect(resizeInstances[0].disconnect).toHaveBeenCalled()
    expect(mutationDisconnect).toHaveBeenCalled()
    expect(cancelFrame).toHaveBeenCalled()
  })
})

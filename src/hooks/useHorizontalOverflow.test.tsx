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

type Box = {
  scrollLeft: number
  clientWidth: number
  scrollWidth: number
  offsetWidth?: number
}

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
      {showInner && (
        <div className="scroller" data-testid="inner">
          <div data-testid="content" />
        </div>
      )}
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
// Changing `innerKey` swaps in a new scrolling element, as a grid does when
// it remounts its scroller. `rows` adds children inside it without
// replacing it, as a grid does while rows scroll in and out.
function ProbeWithCheck({
  isHidden,
  innerKey = 'a',
  rows = 0,
}: {
  isHidden: (box: HTMLElement, container: HTMLElement) => boolean
  innerKey?: string
  rows?: number
}) {
  const [ref, moreRight] = useHorizontalOverflow('.scroller', isHidden)
  return (
    <div ref={ref} data-testid="container">
      <div key={innerKey} className="scroller" data-testid="inner">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="row" />
        ))}
      </div>
      <span data-testid="result">{String(moreRight)}</span>
    </div>
  )
}

// A stand-in for a DataGrid: a header row whose cells set their widths in
// inline styles, and a scrolling element with a row. `styleWatch` is passed
// straight to the hook. Changing `headerKey` swaps in a new header row.
function ProbeWithStyles({
  isHidden,
  styleWatch,
  headerKey = 'a',
}: {
  isHidden: (box: HTMLElement, container: HTMLElement) => boolean
  styleWatch?: string
  headerKey?: string
}) {
  const [ref, moreRight] = useHorizontalOverflow(
    '.scroller',
    isHidden,
    styleWatch
  )
  return (
    <div ref={ref} data-testid="container">
      <div key={headerKey} className="headers" data-testid="headers">
        <div data-testid="header-cell" />
      </div>
      <div className="scroller" data-testid="inner">
        <div className="row" data-testid="row" />
      </div>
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
    // The hook records the starting scroll of 0 when it finds the element.
    fireEvent.scroll(other)
    expect(container.style.getPropertyValue('--scroll-left')).toBe('0px')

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

  it('does not re-measure on a scroll that leaves scrollLeft unchanged', async () => {
    const isHidden = jest.fn(() => false)
    render(<ProbeWithCheck isHidden={isHidden} />)
    const inner = screen.getByTestId('inner')
    setBox(inner, overflowing)
    await flushFrame()
    isHidden.mockClear()

    // An up or down scroll fires the same event but moves nothing sideways.
    Object.defineProperty(inner, 'scrollTop', {
      configurable: true,
      value: 300,
    })
    fireEvent.scroll(inner)
    await flushFrame()

    expect(isHidden).not.toHaveBeenCalled()

    // A sideways scroll still measures.
    setBox(inner, { ...overflowing, scrollLeft: 50 })
    fireEvent.scroll(inner)
    await flushFrame()
    expect(isHidden).toHaveBeenCalledTimes(1)
  })

  it('sets --scrollbar-width from the gap between offsetWidth and clientWidth', async () => {
    await renderWith({ ...overflowing, offsetWidth: 417 })
    expect(
      screen
        .getByTestId('container')
        .style.getPropertyValue('--scrollbar-width')
    ).toBe('17px')
  })

  it('sets --scrollbar-width to 0 when the scrollbar overlays the content', async () => {
    await renderWith({ ...overflowing, offsetWidth: 400 })
    expect(
      screen
        .getByTestId('container')
        .style.getPropertyValue('--scrollbar-width')
    ).toBe('0px')
  })

  it('watches the scrolling element and its children for resizes', async () => {
    await renderWith(fitting)
    const observe = resizeInstances[0].observe
    expect(observe).toHaveBeenCalledWith(screen.getByTestId('inner'))
    expect(observe).toHaveBeenCalledWith(screen.getByTestId('content'))
  })

  it('re-attaches its observers when the scrolling element is replaced', async () => {
    const isHidden = jest.fn(() => false)
    const { rerender } = render(<ProbeWithCheck isHidden={isHidden} />)
    await flushFrame()
    const first = screen.getByTestId('inner')
    const { observe, disconnect } = resizeInstances[0]
    observe.mockClear()
    disconnect.mockClear()
    isHidden.mockClear()

    rerender(<ProbeWithCheck isHidden={isHidden} innerKey="b" />)
    const second = screen.getByTestId('inner')
    expect(second).not.toBe(first)
    await flushFrame()

    // Compared by identity, since toHaveBeenCalledWith treats two empty
    // divs as equal.
    const observed = observe.mock.calls.map(([el]) => el)
    expect(disconnect).toHaveBeenCalled()
    expect(observed).toContain(screen.getByTestId('container'))
    expect(observed).toContain(second)
    expect(observed).not.toContain(first)
    // The new element is measured, not the old one.
    expect(isHidden).toHaveBeenCalled()
    for (const [box] of isHidden.mock.calls as unknown as [HTMLElement][]) {
      expect(box).toBe(second)
    }
  })

  it('does not re-measure when a mutation leaves the scrolling element in place', async () => {
    const isHidden = jest.fn(() => false)
    const { rerender } = render(<ProbeWithCheck isHidden={isHidden} />)
    await flushFrame()
    const inner = screen.getByTestId('inner')
    const { observe, disconnect } = resizeInstances[0]
    observe.mockClear()
    disconnect.mockClear()
    isHidden.mockClear()

    rerender(<ProbeWithCheck isHidden={isHidden} rows={3} />)
    expect(screen.getByTestId('inner')).toBe(inner)
    expect(inner.children).toHaveLength(3)
    await flushFrame()

    expect(isHidden).not.toHaveBeenCalled()
    expect(disconnect).not.toHaveBeenCalled()
    expect(observe).not.toHaveBeenCalled()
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
    // CSS variable over the starting value of 0.
    const inner = container.querySelector<HTMLElement>('.scroller')!
    setBox(inner, { ...overflowing, scrollLeft: 120 })
    fireEvent.scroll(inner)
    expect(container.style.getPropertyValue('--scroll-left')).toBe('0px')
    expect(resizeInstances[0].disconnect).toHaveBeenCalled()
    expect(mutationDisconnect).toHaveBeenCalled()
    expect(cancelFrame).toHaveBeenCalled()
  })
  describe('with a style watch selector', () => {
    // Renders, lets the first measure run, then clears the check so only
    // later measures are counted.
    async function renderStyles(styleWatch?: string) {
      const isHidden = jest.fn(() => false)
      const utils = render(
        <ProbeWithStyles isHidden={isHidden} styleWatch={styleWatch} />
      )
      await flushFrame()
      isHidden.mockClear()
      return { ...utils, isHidden }
    }

    it('re-measures when a style changes inside the watched element', async () => {
      const { isHidden } = await renderStyles('.headers')
      isHidden.mockReturnValue(true)

      screen.getByTestId('header-cell').style.width = '120px'
      await flushFrame()

      expect(isHidden).toHaveBeenCalledTimes(1)
      expect(result()).toBe('true')
    })

    it('ignores other attribute changes inside the watched element', async () => {
      const { isHidden } = await renderStyles('.headers')

      const cell = screen.getByTestId('header-cell')
      cell.className = 'wide'
      cell.dataset.width = '120'
      await flushFrame()

      expect(isHidden).not.toHaveBeenCalled()
    })

    it('ignores style changes outside the watched element', async () => {
      const { isHidden } = await renderStyles('.headers')

      screen.getByTestId('row').style.width = '120px'
      screen.getByTestId('inner').style.width = '400px'
      await flushFrame()

      expect(isHidden).not.toHaveBeenCalled()
    })

    it('does not watch styles when no selector is given', async () => {
      const { isHidden } = await renderStyles()

      screen.getByTestId('header-cell').style.width = '120px'
      await flushFrame()

      expect(isHidden).not.toHaveBeenCalled()
    })

    it('moves to a new watched element when the old one is replaced', async () => {
      const { isHidden, rerender } = await renderStyles('.headers')
      const firstCell = screen.getByTestId('header-cell')

      rerender(
        <ProbeWithStyles
          isHidden={isHidden}
          styleWatch=".headers"
          headerKey="b"
        />
      )
      const secondCell = screen.getByTestId('header-cell')
      expect(secondCell).not.toBe(firstCell)
      // Finding the new element measures once.
      await flushFrame()
      expect(isHidden).toHaveBeenCalledTimes(1)
      isHidden.mockClear()

      // The old element is no longer watched.
      firstCell.style.width = '120px'
      await flushFrame()
      expect(isHidden).not.toHaveBeenCalled()

      secondCell.style.width = '120px'
      await flushFrame()
      expect(isHidden).toHaveBeenCalledTimes(1)
    })

    it('stops watching styles on unmount', async () => {
      const { isHidden, unmount } = await renderStyles('.headers')
      // Kept so a style can still be set after the tree is gone. A style
      // observer left connected would still see it.
      const cell = screen.getByTestId('header-cell')
      const frame = jest.spyOn(window, 'requestAnimationFrame')

      unmount()
      cell.style.width = '120px'
      await flushFrame()

      expect(frame).not.toHaveBeenCalled()
      expect(isHidden).not.toHaveBeenCalled()
    })
  })
})

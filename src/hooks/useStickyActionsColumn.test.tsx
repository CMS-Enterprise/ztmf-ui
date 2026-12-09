import { act, fireEvent, render, screen } from '@testing-library/react'
import useStickyActionsColumn, {
  columnsUnderPinned,
  hiddenUnderPinned,
  pinnedLeftEdge,
  pinnedTravel,
  stickyActionsSx,
} from './useStickyActionsColumn'

describe('hiddenUnderPinned', () => {
  it('is the width of the cell that reaches past the pinned column', () => {
    expect(hiddenUnderPinned(950, 800)).toBe(150)
  })

  it('is 0 when the cell ends right where the pinned column starts', () => {
    expect(hiddenUnderPinned(800, 800)).toBe(0)
  })

  it('is 0 when the cell ends before the pinned column', () => {
    expect(hiddenUnderPinned(600, 800)).toBe(0)
  })

  it('rounds fractional overlaps to whole pixels', () => {
    expect(hiddenUnderPinned(800.4, 800)).toBe(0)
    expect(hiddenUnderPinned(800.6, 800)).toBe(1)
    expect(hiddenUnderPinned(810.5, 800)).toBe(11)
  })
})

type Rect = { left: number; right: number }

// jsdom does no layout, so every rect reads as 0. Pin the left and right
// edges the code reads on each element.
function setRect(el: HTMLElement, { left, right }: Rect) {
  el.getBoundingClientRect = () =>
    ({
      left,
      right,
      x: left,
      y: 0,
      top: 0,
      bottom: 40,
      width: right - left,
      height: 40,
      toJSON: () => ({}),
    }) as DOMRect
}

// Builds a bare-bones grid: a scroller plus one header cell per field, each
// placed at the given rect.
function buildGrid(headers: Record<string, Rect>) {
  const container = document.createElement('div')
  const scroller = document.createElement('div')
  scroller.className = 'MuiDataGrid-virtualScroller'
  container.appendChild(scroller)
  for (const [field, rect] of Object.entries(headers)) {
    const header = document.createElement('div')
    header.className = 'MuiDataGrid-columnHeader'
    header.dataset.field = field
    setRect(header, rect)
    container.appendChild(header)
  }
  return { container, scroller }
}

const actionsHeader: Rect = { left: 800, right: 900 }

describe('columnsUnderPinned', () => {
  it('is false when there is no actions header', () => {
    const { container, scroller } = buildGrid({
      name: { left: 0, right: 2000 },
    })
    expect(columnsUnderPinned(scroller, container)).toBe(false)
  })

  it('is true when a header reaches 2px under the actions header', () => {
    const { container, scroller } = buildGrid({
      name: { left: 0, right: 400 },
      score: { left: 400, right: 802 },
      actions: actionsHeader,
    })
    expect(columnsUnderPinned(scroller, container)).toBe(true)
  })

  it('is false when a header only touches the actions header', () => {
    const { container, scroller } = buildGrid({
      name: { left: 0, right: 800 },
      actions: actionsHeader,
    })
    expect(columnsUnderPinned(scroller, container)).toBe(false)
  })

  it('allows 1px of overlap for rounding', () => {
    const { container, scroller } = buildGrid({
      name: { left: 0, right: 801 },
      actions: actionsHeader,
    })
    expect(columnsUnderPinned(scroller, container)).toBe(false)
  })

  it('does not count the actions header against itself', () => {
    // The actions header's own right edge is far past its left edge, so
    // only skipping it keeps this false.
    const { container, scroller } = buildGrid({ actions: actionsHeader })
    expect(columnsUnderPinned(scroller, container)).toBe(false)
  })

  it('measures against the actions body cell when there is one', () => {
    // The header says the name column only touches the pinned one, but the
    // body cell, which lines up with the columns under it, starts earlier.
    const { container, scroller } = buildGrid({
      name: { left: 0, right: 800 },
      actions: actionsHeader,
    })
    addActionsCell(scroller, { left: 780, right: 880 })
    expect(columnsUnderPinned(scroller, container)).toBe(true)
  })
})

// Adds a body cell for the actions column inside the scroller.
function addActionsCell(scroller: HTMLElement, rect: Rect) {
  const cell = document.createElement('div')
  cell.className = 'MuiDataGrid-cell'
  cell.dataset.field = 'actions'
  setRect(cell, rect)
  scroller.appendChild(cell)
  return cell
}

describe('pinnedLeftEdge', () => {
  it('prefers the actions body cell over the header', () => {
    const { container, scroller } = buildGrid({ actions: actionsHeader })
    addActionsCell(scroller, { left: 780, right: 880 })
    expect(pinnedLeftEdge(container)).toBe(780)
  })

  it('falls back to the actions header when there are no rows', () => {
    const { container } = buildGrid({
      name: { left: 0, right: 400 },
      actions: actionsHeader,
    })
    expect(pinnedLeftEdge(container)).toBe(800)
  })

  it('is null when there is no actions column', () => {
    const { container } = buildGrid({ name: { left: 0, right: 400 } })
    expect(pinnedLeftEdge(container)).toBeNull()
  })
})

type Offset = { offsetLeft: number; offsetWidth: number }

// jsdom does no layout, so offsets and client sizes read as 0. Pin the ones
// pinnedTravel reads.
function setOffsets(
  el: HTMLElement,
  values: Partial<Offset & { clientWidth: number }>
) {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(el, key, { configurable: true, value })
  }
}

// Builds a grid whose header cells sit at the given layout offsets, with a
// scroller of the given visible width.
function buildOffsetGrid(headers: Record<string, Offset>, clientWidth: number) {
  const { container, scroller } = buildGrid({})
  setOffsets(scroller, { clientWidth })
  for (const [field, offset] of Object.entries(headers)) {
    const header = document.createElement('div')
    header.className = 'MuiDataGrid-columnHeader'
    header.dataset.field = field
    setOffsets(header, offset)
    container.appendChild(header)
  }
  return { container, scroller }
}

describe('pinnedTravel', () => {
  it('is 0 when every column fits', () => {
    // 400 of columns plus 100 of actions fits in 600.
    const { container, scroller } = buildOffsetGrid(
      {
        name: { offsetLeft: 0, offsetWidth: 400 },
        actions: { offsetLeft: 400, offsetWidth: 100 },
      },
      600
    )
    expect(pinnedTravel(scroller, container)).toBe(0)
  })

  it('is how far the columns overflow the visible width', () => {
    // 900 of columns plus 100 of actions is 400 more than the 600 shown.
    const { container, scroller } = buildOffsetGrid(
      {
        name: { offsetLeft: 0, offsetWidth: 400 },
        score: { offsetLeft: 400, offsetWidth: 500 },
        actions: { offsetLeft: 900, offsetWidth: 100 },
      },
      600
    )
    expect(pinnedTravel(scroller, container)).toBe(400)
  })

  it('is 0 when there is no actions header', () => {
    const { container, scroller } = buildOffsetGrid(
      { name: { offsetLeft: 0, offsetWidth: 2000 } },
      600
    )
    expect(pinnedTravel(scroller, container)).toBe(0)
  })
})

describe('stickyActionsSx', () => {
  const rules = stickyActionsSx as Record<string, Record<string, unknown>>
  const headerRule = rules['& .MuiDataGrid-columnHeader[data-field="actions"]']
  const cellRule = rules['& .MuiDataGrid-cell[data-field="actions"]']

  it('keeps the header cell clear of the vertical scrollbar', () => {
    expect(headerRule.position).toBe('sticky')
    expect(headerRule.right).toBe('var(--scrollbar-width, 0px)')
  })

  it('stacks the header cell above the grid column separators', () => {
    // The separators sit at z-index 100.
    expect(headerRule.zIndex).toBeGreaterThan(100)
  })

  it('shifts the header cell back only as far as the body cells stick', () => {
    expect(headerRule.transform).toBe(
      'translateX(min(var(--scroll-left, 0px), var(--pinned-travel, 100vw)))'
    )
  })

  it('pins the body cells to the right edge', () => {
    expect(cellRule).toMatchObject({ position: 'sticky', right: 0, zIndex: 2 })
  })
})

// Lets queued observer callbacks run, then fires the pending animation
// frame.
async function flushFrame() {
  await act(async () => {
    await Promise.resolve()
    jest.advanceTimersByTime(20)
  })
}

type ProbeProps = { columnCount?: number }

// A stand-in for a DataGrid: a scroller, a header row, and one body row with
// a plain cell, a cell the actions column covers, and an actions cell.
function Probe({ columnCount = 3 }: ProbeProps) {
  const { ref, gridProps } = useStickyActionsColumn(columnCount)
  return (
    <div ref={ref} data-testid="container">
      <div
        data-testid="grid-props"
        data-column-buffer={gridProps.columnBuffer}
        className={gridProps.className}
      />
      <div className="MuiDataGrid-columnHeaders">
        <div className="MuiDataGrid-columnHeader" data-field="name" />
        <div className="MuiDataGrid-columnHeader" data-field="score" />
        <div className="MuiDataGrid-columnHeader" data-field="actions" />
      </div>
      <div className="MuiDataGrid-virtualScroller" data-testid="scroller">
        <div
          className="MuiDataGrid-cell"
          data-field="name"
          data-testid="name-cell"
          tabIndex={-1}
        >
          <span tabIndex={-1} data-testid="name-inner" />
        </div>
        <div
          className="MuiDataGrid-cell"
          data-field="score"
          data-testid="score-cell"
          tabIndex={-1}
        />
        <div
          className="MuiDataGrid-cell"
          data-field="actions"
          data-testid="actions-cell"
          tabIndex={-1}
        />
      </div>
    </div>
  )
}

const header = (field: string) =>
  document.querySelector<HTMLElement>(
    `.MuiDataGrid-columnHeader[data-field="${field}"]`
  )!

// Places the columns so the score column reaches `scoreRight`, with the
// actions column starting at 800. The actions body cell is what the focus
// handler measures against, with the header as the fallback.
function placeColumns(scoreRight: number) {
  setRect(header('name'), { left: 0, right: 400 })
  setRect(header('score'), { left: 400, right: scoreRight })
  setRect(header('actions'), actionsHeader)
  setRect(screen.getByTestId('name-cell'), { left: 0, right: 400 })
  setRect(screen.getByTestId('score-cell'), { left: 400, right: scoreRight })
  setRect(screen.getByTestId('actions-cell'), actionsHeader)
}

describe('useStickyActionsColumn', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('renders every column by setting columnBuffer to the column count', () => {
    render(<Probe columnCount={7} />)
    expect(screen.getByTestId('grid-props')).toHaveAttribute(
      'data-column-buffer',
      '7'
    )
  })

  it('sets the has-more-right class while a column sits under the actions column', async () => {
    render(<Probe />)
    placeColumns(950)
    await flushFrame()
    expect(screen.getByTestId('grid-props')).toHaveClass('has-more-right')
  })

  it('leaves the class off when every column ends before the actions column', async () => {
    render(<Probe />)
    placeColumns(800)
    await flushFrame()
    expect(screen.getByTestId('grid-props')).not.toHaveClass('has-more-right')
  })

  it('drops the class once the covered column scrolls into view', async () => {
    render(<Probe />)
    placeColumns(950)
    await flushFrame()
    expect(screen.getByTestId('grid-props')).toHaveClass('has-more-right')

    placeColumns(800)
    // A scroll that leaves scrollLeft where it was is skipped, so move it.
    const scroller = screen.getByTestId('scroller')
    scroller.scrollLeft = 150
    fireEvent.scroll(scroller)
    await flushFrame()
    expect(screen.getByTestId('grid-props')).not.toHaveClass('has-more-right')
  })

  it('checks again when a header cell gets a new inline width', async () => {
    render(<Probe />)
    placeColumns(800)
    await flushFrame()
    expect(screen.getByTestId('grid-props')).not.toHaveClass('has-more-right')

    // On a window resize the grid lays out its columns again and writes
    // the new widths inline. No scroll or resize event follows, so only the
    // style change can trigger the check.
    placeColumns(950)
    header('score').style.width = '550px'
    await flushFrame()
    expect(screen.getByTestId('grid-props')).toHaveClass('has-more-right')
  })

  it('sets --pinned-travel on the container when it measures', async () => {
    render(<Probe />)
    setOffsets(header('name'), { offsetLeft: 0, offsetWidth: 400 })
    setOffsets(header('score'), { offsetLeft: 400, offsetWidth: 500 })
    setOffsets(header('actions'), { offsetLeft: 900, offsetWidth: 100 })
    setOffsets(screen.getByTestId('scroller'), { clientWidth: 600 })
    await flushFrame()
    expect(
      screen.getByTestId('container').style.getPropertyValue('--pinned-travel')
    ).toBe('400px')
  })

  describe('when a cell gets keyboard focus', () => {
    it('scrolls a covered cell out from under the actions column after a frame', async () => {
      render(<Probe />)
      placeColumns(950)
      await flushFrame()
      const scroller = screen.getByTestId('scroller')
      scroller.scrollLeft = 100

      fireEvent.focusIn(screen.getByTestId('score-cell'))
      // Nothing moves until the frame, so the grid's own scroll lands first.
      expect(scroller.scrollLeft).toBe(100)
      await flushFrame()

      expect(scroller.scrollLeft).toBe(250)
    })

    it('scrolls when focus lands on an element inside a covered cell', async () => {
      render(<Probe />)
      placeColumns(950)
      // Make the name cell the covered one this time.
      setRect(screen.getByTestId('name-cell'), { left: 700, right: 830 })
      await flushFrame()
      const scroller = screen.getByTestId('scroller')

      fireEvent.focusIn(screen.getByTestId('name-inner'))
      await flushFrame()

      expect(scroller.scrollLeft).toBe(30)
    })

    it('scrolls a covered header cell too', async () => {
      render(<Probe />)
      placeColumns(950)
      await flushFrame()
      const scroller = screen.getByTestId('scroller')

      fireEvent.focusIn(header('score'))
      await flushFrame()

      expect(scroller.scrollLeft).toBe(150)
    })

    it('leaves the scroll alone for a cell that is fully in view', async () => {
      render(<Probe />)
      placeColumns(950)
      await flushFrame()
      const scroller = screen.getByTestId('scroller')
      scroller.scrollLeft = 100

      fireEvent.focusIn(screen.getByTestId('name-cell'))
      await flushFrame()

      expect(scroller.scrollLeft).toBe(100)
    })

    it('leaves the scroll alone for an actions cell', async () => {
      render(<Probe />)
      placeColumns(950)
      // Give the actions cell a rect that would count as covered if it were
      // measured, so only the field check keeps the scroll still.
      setRect(screen.getByTestId('actions-cell'), { left: 850, right: 1000 })
      await flushFrame()
      const scroller = screen.getByTestId('scroller')
      const frame = jest.spyOn(window, 'requestAnimationFrame')

      fireEvent.focusIn(screen.getByTestId('actions-cell'))
      await flushFrame()

      expect(frame).not.toHaveBeenCalled()
      expect(scroller.scrollLeft).toBe(0)
    })

    it('leaves the scroll alone for focus that follows a mouse press', async () => {
      render(<Probe />)
      placeColumns(950)
      await flushFrame()
      const scroller = screen.getByTestId('scroller')
      const scoreCell = screen.getByTestId('score-cell')

      fireEvent.pointerDown(scoreCell)
      fireEvent.focusIn(scoreCell)
      await flushFrame()

      expect(scroller.scrollLeft).toBe(0)
    })

    it('scrolls again once a key is pressed after a mouse press', async () => {
      render(<Probe />)
      placeColumns(950)
      await flushFrame()
      const scroller = screen.getByTestId('scroller')
      const scoreCell = screen.getByTestId('score-cell')

      fireEvent.pointerDown(scoreCell)
      fireEvent.keyDown(scoreCell, { key: 'ArrowRight' })
      fireEvent.focusIn(scoreCell)
      await flushFrame()

      expect(scroller.scrollLeft).toBe(150)
    })

    it('counts a key pressed outside the grid, such as Tab into it', async () => {
      render(<Probe />)
      placeColumns(950)
      await flushFrame()
      const scroller = screen.getByTestId('scroller')
      const scoreCell = screen.getByTestId('score-cell')

      fireEvent.pointerDown(scoreCell)
      fireEvent.keyDown(document.body, { key: 'Tab' })
      fireEvent.focusIn(scoreCell)
      await flushFrame()

      expect(scroller.scrollLeft).toBe(150)
    })

    it('ignores focus outside any grid cell', async () => {
      render(<Probe />)
      placeColumns(950)
      await flushFrame()
      const frame = jest.spyOn(window, 'requestAnimationFrame')

      fireEvent.focusIn(screen.getByTestId('grid-props'))

      expect(frame).not.toHaveBeenCalled()
    })
  })

  it('removes its focus listener and cancels a pending frame on unmount', async () => {
    const { unmount } = render(<Probe />)
    placeColumns(950)
    await flushFrame()
    const container = screen.getByTestId('container')
    const scroller = screen.getByTestId('scroller')
    const scoreCell = screen.getByTestId('score-cell')
    const removeListener = jest.spyOn(container, 'removeEventListener')
    const removeDocListener = jest.spyOn(document, 'removeEventListener')
    const cancelFrame = jest.spyOn(window, 'cancelAnimationFrame')

    // Queue a scroll, then unmount before its frame runs.
    fireEvent.focusIn(scoreCell)
    cancelFrame.mockClear()
    unmount()
    await flushFrame()

    expect(removeListener).toHaveBeenCalledWith('focusin', expect.any(Function))
    expect(removeDocListener).toHaveBeenCalledWith(
      'pointerdown',
      expect.any(Function),
      true
    )
    expect(removeDocListener).toHaveBeenCalledWith(
      'keydown',
      expect.any(Function),
      true
    )
    expect(cancelFrame).toHaveBeenCalled()
    expect(scroller.scrollLeft).toBe(0)

    // A focus after unmount reaches no listener.
    const frame = jest.spyOn(window, 'requestAnimationFrame')
    fireEvent.focusIn(scoreCell)
    expect(frame).not.toHaveBeenCalled()
  })
})

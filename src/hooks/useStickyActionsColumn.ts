import { useCallback, useEffect, useState } from 'react'
import { alpha, type Theme } from '@mui/material/styles'
import type { SystemStyleObject } from '@mui/system'
import useHorizontalOverflow from '@/hooks/useHorizontalOverflow'
import { colors } from '@/theme/tokens'

/** The DataGrid element that scrolls the rows sideways. */
const SCROLLER = '.MuiDataGrid-virtualScroller'

/** The grid's header row, which sets each column's width inline. */
const HEADER_ROW = '.MuiDataGrid-columnHeaders'

/** Class set on the grid root while columns are hidden past the right edge. */
const MORE_RIGHT_CLASS = 'has-more-right'

/** The pinned column's body cells, and its header for an empty grid. */
const PINNED_CELL = '.MuiDataGrid-cell[data-field="actions"]'
const PINNED_HEADER = '.MuiDataGrid-columnHeader[data-field="actions"]'

/** Above the DataGrid's column separators, which sit at z-index 100. */
const PINNED_HEADER_Z = 101

/**
 * DataGrid styles that pin the `actions` column to the grid's right edge.
 *
 * Pinning is a DataGrid Pro feature, so this is plain CSS sticky. The cell
 * needs a solid background to hide what scrolls under it, so the row's hover
 * and selected tints are layered on top of it. A row with its own background
 * sets `--actions-bg` to match. While more columns sit under the pinned one,
 * a divider and a soft shade on its left show that the grid scrolls.
 *
 * The grid moves its header row with a transform instead of scrolling it, so
 * sticky alone leaves the header cell behind. It is shifted back by the
 * body's scroll distance, but only as far as the body cells stick: see
 * {@link pinnedTravel}. The header row also runs over the body's vertical
 * scrollbar, so the header cell sticks that far in from the edge.
 *
 * Spread it into the DataGrid's `sx`, before the grid's own rules.
 */
export const stickyActionsSx: SystemStyleObject<Theme> = {
  '& .MuiDataGrid-row': {
    '--actions-tint': 'transparent',
  },
  '& .MuiDataGrid-row:hover': {
    '--actions-tint': (theme: Theme) => theme.palette.action.hover,
  },
  '& .MuiDataGrid-row.Mui-selected': {
    '--actions-tint': (theme: Theme) =>
      alpha(theme.palette.primary.main, theme.palette.action.selectedOpacity),
  },
  '& .MuiDataGrid-row.Mui-selected:hover': {
    '--actions-tint': (theme: Theme) =>
      alpha(
        theme.palette.primary.main,
        theme.palette.action.selectedOpacity + theme.palette.action.hoverOpacity
      ),
  },
  [`& ${PINNED_CELL}`]: {
    position: 'sticky',
    right: 0,
    zIndex: 2,
    backgroundColor: `var(--actions-bg, ${colors.white})`,
    backgroundImage:
      'linear-gradient(var(--actions-tint), var(--actions-tint))',
  },
  [`& ${PINNED_HEADER}`]: {
    position: 'sticky',
    right: 'var(--scrollbar-width, 0px)',
    zIndex: PINNED_HEADER_Z,
    backgroundColor: colors.neutral50,
    transform:
      'translateX(min(var(--scroll-left, 0px), var(--pinned-travel, 100vw)))',
  },
  [`&.${MORE_RIGHT_CLASS} [data-field="actions"]`]: {
    boxShadow: `inset 1px 0 0 ${colors.neutral200}, -12px 0 12px -12px ${alpha(colors.neutral900, 0.3)}`,
  },
}

/**
 * How far a focused cell reaches under the pinned column, in pixels.
 *
 * @param {number} cellRight - Right edge of the focused cell.
 * @param {number} pinnedLeft - Left edge of the pinned actions column.
 * @returns {number} The hidden width, or 0 when the cell is fully in view.
 */
export function hiddenUnderPinned(
  cellRight: number,
  pinnedLeft: number
): number {
  return Math.max(0, Math.round(cellRight - pinnedLeft))
}

/**
 * Finds the left edge of the pinned actions column. Measured on a body cell,
 * which lines up with the columns under it; the header is the fallback for
 * a grid with no rows.
 *
 * @param {HTMLElement} container - The element that wraps the grid.
 * @returns {number | null} The left edge, or null when there is no column.
 */
export function pinnedLeftEdge(container: HTMLElement): number | null {
  const pinned =
    container.querySelector<HTMLElement>(PINNED_CELL) ??
    container.querySelector<HTMLElement>(PINNED_HEADER)
  return pinned ? pinned.getBoundingClientRect().left : null
}

/**
 * Tells whether any column sits under the pinned actions column. Measured
 * from the header cells rather than the scroll width, because the grid can
 * scroll a few pixels into an empty filler cell even when every column fits.
 *
 * @param {HTMLElement} _box - The grid's scrolling element (unused).
 * @param {HTMLElement} container - The element that wraps the grid.
 * @returns {boolean} True while a column is hidden under the pinned one.
 */
export function columnsUnderPinned(
  _box: HTMLElement,
  container: HTMLElement
): boolean {
  const pinnedLeft = pinnedLeftEdge(container)
  if (pinnedLeft === null) return false
  return [
    ...container.querySelectorAll<HTMLElement>('.MuiDataGrid-columnHeader'),
  ].some(
    (header) =>
      header.dataset.field !== 'actions' &&
      hiddenUnderPinned(header.getBoundingClientRect().right, pinnedLeft) > 1
  )
}

/**
 * How far the grid scrolls while the pinned body cells stay stuck to its
 * right edge. Once the scroll passes this, the cells move left with the rest
 * of the row: a grid whose columns fit can still scroll a few pixels into an
 * empty filler cell, and there the cells were never stuck.
 *
 * Worked out from where the column would sit without sticky, which is the
 * right edge of the columns before it. `offsetLeft` leaves out the transform
 * the grid scrolls its header row with.
 *
 * @param {HTMLElement} box - The grid's scrolling element.
 * @param {HTMLElement} container - The element that wraps the grid.
 * @returns {number} The distance in pixels, 0 when nothing is stuck.
 */
export function pinnedTravel(box: HTMLElement, container: HTMLElement): number {
  const headers = [
    ...container.querySelectorAll<HTMLElement>('.MuiDataGrid-columnHeader'),
  ]
  const pinned = headers.find((header) => header.dataset.field === 'actions')
  if (!pinned) return 0
  const start = Math.max(
    0,
    ...headers
      .filter((header) => header !== pinned)
      .map((header) => header.offsetLeft + header.offsetWidth)
  )
  return Math.max(0, start + pinned.offsetWidth - box.clientWidth)
}

/**
 * Measures the grid after a scroll or layout change: records
 * {@link pinnedTravel} as the `--pinned-travel` CSS variable for the header,
 * then tells whether a column sits under the pinned one.
 *
 * @param {HTMLElement} box - The grid's scrolling element.
 * @param {HTMLElement} container - The element that wraps the grid.
 * @returns {boolean} True while a column is hidden under the pinned one.
 */
function measurePinned(box: HTMLElement, container: HTMLElement): boolean {
  container.style.setProperty(
    '--pinned-travel',
    `${pinnedTravel(box, container)}px`
  )
  return columnsUnderPinned(box, container)
}

/** What {@link useStickyActionsColumn} hands back. */
export type StickyActionsColumn = {
  /** Ref callback for the Box that wraps the DataGrid. */
  ref: (node: HTMLElement | null) => void
  /** Props to spread onto the DataGrid. */
  gridProps: {
    className: string | undefined
    columnBuffer: number
  }
}

/**
 * Keeps a DataGrid's `actions` column pinned to its right edge while the
 * grid scrolls sideways. Use it with {@link stickyActionsSx}.
 *
 *   const sticky = useStickyActionsColumn(columns.length)
 *   <Box ref={sticky.ref}>
 *     <DataGrid {...sticky.gridProps} sx={{ ...stickyActionsSx }} />
 *   </Box>
 *
 * Every column is rendered, not just the ones on screen, so the actions
 * column is always in the DOM. When keyboard focus lands on a cell that the
 * pinned column covers, the grid scrolls on until the cell is in view: the
 * grid itself only scrolls a cell to its right edge, which is under the
 * pinned column. Focus from a mouse press is left alone, because scrolling
 * between the press and the release would move the target out from under
 * the pointer and lose the click.
 * @param {number} columnCount - How many columns the grid has.
 * @returns {StickyActionsColumn} The wrapper ref and the DataGrid props.
 */
export default function useStickyActionsColumn(
  columnCount: number
): StickyActionsColumn {
  const [overflowRef, moreRight] = useHorizontalOverflow(
    SCROLLER,
    measurePinned,
    HEADER_ROW
  )
  const [container, setContainer] = useState<HTMLElement | null>(null)
  const ref = useCallback(
    (node: HTMLElement | null) => {
      overflowRef(node)
      setContainer(node)
    },
    [overflowRef]
  )

  useEffect(() => {
    if (!container) return
    let frame = 0
    // Set by a press and cleared by the next key, so focus that follows a
    // click is skipped and focus that follows Tab or an arrow key is not.
    // Listened for on the whole page, since Tab can come from outside.
    const doc = container.ownerDocument
    let fromPointer = false
    const onPointerDown = () => {
      fromPointer = true
    }
    const onKeyDown = () => {
      fromPointer = false
    }
    const onFocusIn = (event: FocusEvent) => {
      if (fromPointer) return
      const cell = (event.target as HTMLElement).closest<HTMLElement>(
        '.MuiDataGrid-cell, .MuiDataGrid-columnHeader'
      )
      if (!cell || cell.dataset.field === 'actions') return
      // Measure in the next frame, after the grid's own scroll to the cell.
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const scroller = container.querySelector<HTMLElement>(SCROLLER)
        const pinnedLeft = pinnedLeftEdge(container)
        if (!scroller || pinnedLeft === null) return
        const hidden = hiddenUnderPinned(
          cell.getBoundingClientRect().right,
          pinnedLeft
        )
        if (hidden > 0) scroller.scrollLeft += hidden
      })
    }
    doc.addEventListener('pointerdown', onPointerDown, true)
    doc.addEventListener('keydown', onKeyDown, true)
    container.addEventListener('focusin', onFocusIn)
    return () => {
      cancelAnimationFrame(frame)
      doc.removeEventListener('pointerdown', onPointerDown, true)
      doc.removeEventListener('keydown', onKeyDown, true)
      container.removeEventListener('focusin', onFocusIn)
    }
  }, [container])

  return {
    ref,
    gridProps: {
      className: moreRight ? MORE_RIGHT_CLASS : undefined,
      columnBuffer: columnCount,
    },
  }
}

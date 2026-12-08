import { useCallback, useEffect, useState } from 'react'
import { alpha, type Theme } from '@mui/material/styles'
import type { SystemStyleObject } from '@mui/system'
import useHorizontalOverflow from '@/hooks/useHorizontalOverflow'
import { colors } from '@/theme/tokens'

/** The DataGrid element that scrolls the rows sideways. */
const SCROLLER = '.MuiDataGrid-virtualScroller'

/** Class set on the grid root while columns are hidden past the right edge. */
const MORE_RIGHT_CLASS = 'has-more-right'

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
 * body's scroll distance, which {@link useStickyActionsColumn} provides.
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
  '& .MuiDataGrid-cell[data-field="actions"], & .MuiDataGrid-columnHeader[data-field="actions"]':
    {
      position: 'sticky',
      right: 0,
      zIndex: 2,
    },
  '& .MuiDataGrid-cell[data-field="actions"]': {
    backgroundColor: `var(--actions-bg, ${colors.white})`,
    backgroundImage:
      'linear-gradient(var(--actions-tint), var(--actions-tint))',
  },
  '& .MuiDataGrid-columnHeader[data-field="actions"]': {
    backgroundColor: colors.neutral50,
    transform: 'translateX(var(--scroll-left, 0px))',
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
  const pinned = container.querySelector<HTMLElement>(
    '.MuiDataGrid-columnHeader[data-field="actions"]'
  )
  if (!pinned) return false
  const pinnedLeft = pinned.getBoundingClientRect().left
  return [
    ...container.querySelectorAll<HTMLElement>('.MuiDataGrid-columnHeader'),
  ].some(
    (header) =>
      header !== pinned &&
      hiddenUnderPinned(header.getBoundingClientRect().right, pinnedLeft) > 1
  )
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
 * pinned column.
 * @param {number} columnCount - How many columns the grid has.
 * @returns {StickyActionsColumn} The wrapper ref and the DataGrid props.
 */
export default function useStickyActionsColumn(
  columnCount: number
): StickyActionsColumn {
  const [overflowRef, moreRight] = useHorizontalOverflow(
    SCROLLER,
    columnsUnderPinned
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
    const onFocusIn = (event: FocusEvent) => {
      const cell = (event.target as HTMLElement).closest<HTMLElement>(
        '.MuiDataGrid-cell, .MuiDataGrid-columnHeader'
      )
      if (!cell || cell.dataset.field === 'actions') return
      // Measure in the next frame, after the grid's own scroll to the cell.
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const scroller = container.querySelector<HTMLElement>(SCROLLER)
        const pinned = container.querySelector<HTMLElement>(
          '[data-field="actions"]'
        )
        if (!scroller || !pinned) return
        const hidden = hiddenUnderPinned(
          cell.getBoundingClientRect().right,
          pinned.getBoundingClientRect().left
        )
        if (hidden > 0) scroller.scrollLeft += hidden
      })
    }
    container.addEventListener('focusin', onFocusIn)
    return () => {
      cancelAnimationFrame(frame)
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

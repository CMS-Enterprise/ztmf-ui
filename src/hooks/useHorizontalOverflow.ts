import { useCallback, useEffect, useState } from 'react'

/** Measurements of a box that may scroll sideways. */
export type HorizontalScrollBox = Pick<
  HTMLElement,
  'scrollLeft' | 'clientWidth' | 'scrollWidth'
>

/**
 * Tells whether some of a box's content sits past its right edge.
 *
 * Allows one pixel of slack, because browsers round fractional widths and a
 * box scrolled all the way right can still be a fraction short.
 * @param {HorizontalScrollBox} box - The scrolling element.
 * @returns {boolean} True when the user can still scroll right.
 */
export function hasMoreToRight({
  scrollLeft,
  clientWidth,
  scrollWidth,
}: HorizontalScrollBox): boolean {
  return scrollLeft + clientWidth < scrollWidth - 1
}

/**
 * Watches an element inside a container and reports whether it can still
 * scroll right, so the page can show a hint that more columns are hidden.
 *
 * The container is passed as a callback ref because the scrolling element
 * may mount later than the container, as a DataGrid's does. Scroll events
 * are caught on the container in the capture phase, since they do not
 * bubble up from the inner element. The container also gets two CSS
 * variables: `--scroll-left`, the inner element's scroll distance, and
 * `--scrollbar-width`, the width of its vertical scrollbar (0 when the
 * scrollbar overlays the content).
 * @param {string} selector - CSS selector for the scrolling element inside
 *   the container, e.g. '.MuiDataGrid-virtualScroller'.
 * @param {Function} [isHidden] - Decides whether content is hidden, given
 *   the scrolling element and the container. Defaults to
 *   {@link hasMoreToRight}. Pass a function defined outside the component,
 *   so it keeps the same identity between renders.
 * @param {string} [styleWatch] - CSS selector for an element whose
 *   descendants set their widths in inline styles, e.g. a DataGrid's
 *   '.MuiDataGrid-columnHeaders'. A style change in it re-measures.
 * @returns {[(node: HTMLElement | null) => void, boolean]} A ref callback for
 *   the container, and whether content is hidden past the right edge.
 */
export default function useHorizontalOverflow(
  selector: string,
  isHidden: (
    box: HTMLElement,
    container: HTMLElement
  ) => boolean = hasMoreToRight,
  styleWatch?: string
): [(node: HTMLElement | null) => void, boolean] {
  const [container, setContainer] = useState<HTMLElement | null>(null)
  const [moreRight, setMoreRight] = useState(false)
  const ref = useCallback((node: HTMLElement | null) => setContainer(node), [])

  useEffect(() => {
    if (!container) return
    let frame = 0
    let box: HTMLElement | null = null
    let styled: HTMLElement | null = null
    let lastLeft = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!box) {
          setMoreRight(false)
          return
        }
        container.style.setProperty(
          '--scrollbar-width',
          `${box.offsetWidth - box.clientWidth}px`
        )
        setMoreRight(isHidden(box, container))
      })
    }
    // The container's size covers window resizes. The scrolling element's
    // size changes when a vertical scrollbar comes or goes, and its content's
    // size changes when columns are added or change width. A content element
    // sized to fit its box shrinks with it, though, before the columns are
    // laid out again, so new column widths are caught as style changes.
    const resize = new ResizeObserver(measure)
    resize.observe(container)
    const styles = new MutationObserver(measure)
    const watchStyles = () => {
      if (!styleWatch) return
      const next = container.querySelector<HTMLElement>(styleWatch)
      if (next === styled) return
      styles.disconnect()
      styled = next
      if (styled) {
        styles.observe(styled, {
          attributes: true,
          attributeFilter: ['style'],
          subtree: true,
        })
      }
      measure()
    }
    const watch = () => {
      watchStyles()
      const next = container.querySelector<HTMLElement>(selector)
      if (next === box) return
      resize.disconnect()
      resize.observe(container)
      box = next
      lastLeft = box?.scrollLeft ?? 0
      container.style.setProperty('--scroll-left', `${lastLeft}px`)
      if (box) {
        resize.observe(box)
        for (const child of box.children) resize.observe(child)
      }
      measure()
    }
    // Set right away rather than in the next frame, so styles that follow
    // the scroll do not lag a frame behind it. Scrolling up and down changes
    // nothing sideways, so it skips the measurement.
    const onScroll = (event: Event) => {
      if (!box || event.target !== box) return
      if (box.scrollLeft === lastLeft) return
      lastLeft = box.scrollLeft
      container.style.setProperty('--scroll-left', `${lastLeft}px`)
      measure()
    }
    watch()
    container.addEventListener('scroll', onScroll, true)
    // Only looks for the watched elements mounting or being replaced, so
    // rows swapping in and out while scrolling cost a query or two each.
    const mutation = new MutationObserver(watch)
    mutation.observe(container, { childList: true, subtree: true })
    return () => {
      cancelAnimationFrame(frame)
      container.removeEventListener('scroll', onScroll, true)
      resize.disconnect()
      styles.disconnect()
      mutation.disconnect()
    }
  }, [container, selector, isHidden, styleWatch])

  return [ref, moreRight]
}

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
 * bubble up from the inner element. The container also gets the inner
 * element's scroll distance as the `--scroll-left` CSS variable.
 * @param {string} selector - CSS selector for the scrolling element inside
 *   the container, e.g. '.MuiDataGrid-virtualScroller'.
 * @param {Function} [isHidden] - Decides whether content is hidden, given
 *   the scrolling element and the container. Defaults to
 *   {@link hasMoreToRight}. Pass a function defined outside the component,
 *   so it keeps the same identity between renders.
 * @returns {[(node: HTMLElement | null) => void, boolean]} A ref callback for
 *   the container, and whether content is hidden past the right edge.
 */
export default function useHorizontalOverflow(
  selector: string,
  isHidden: (
    box: HTMLElement,
    container: HTMLElement
  ) => boolean = hasMoreToRight
): [(node: HTMLElement | null) => void, boolean] {
  const [container, setContainer] = useState<HTMLElement | null>(null)
  const [moreRight, setMoreRight] = useState(false)
  const ref = useCallback((node: HTMLElement | null) => setContainer(node), [])

  useEffect(() => {
    if (!container) return
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = container.querySelector<HTMLElement>(selector)
        setMoreRight(box ? isHidden(box, container) : false)
      })
    }
    // Exposed as a CSS variable on the container, set right away rather
    // than in the next frame, so styles that follow the scroll do not lag
    // a frame behind it.
    const onScroll = (event: Event) => {
      const box = container.querySelector<HTMLElement>(selector)
      if (box && event.target === box) {
        container.style.setProperty('--scroll-left', `${box.scrollLeft}px`)
      }
      measure()
    }
    measure()
    container.addEventListener('scroll', onScroll, true)
    // Window resizes change the box width; new rows and columns change the
    // content width without resizing anything.
    const resize = new ResizeObserver(measure)
    resize.observe(container)
    const mutation = new MutationObserver(measure)
    mutation.observe(container, { childList: true, subtree: true })
    return () => {
      cancelAnimationFrame(frame)
      container.removeEventListener('scroll', onScroll, true)
      resize.disconnect()
      mutation.disconnect()
    }
  }, [container, selector, isHidden])

  return [ref, moreRight]
}

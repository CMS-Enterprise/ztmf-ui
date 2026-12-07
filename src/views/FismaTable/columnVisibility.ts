import type { GridColumnVisibilityModel } from '@mui/x-data-grid'

/**
 * Columns dropped when the window is narrower than the lg breakpoint. Every
 * column at its minimum width needs about 1310px, so below 1280 the score,
 * progress and actions columns would sit off to the right inside the grid's
 * own scroll. These four are reference details that the system page also
 * shows, so they go first.
 */
export const NARROW_HIDDEN_FIELDS = [
  'datacenterenvironment',
  'fips',
  'isso_name',
  'opdiv',
] as const

/**
 * Builds the systems grid's column visibility for the current window width.
 *
 * @param {boolean} narrow - True when the window is below the lg breakpoint.
 * @returns {GridColumnVisibilityModel} The fields to hide, each set to false,
 *   or an empty model (every column shown) on a wide window.
 */
export function fismaColumnVisibility(
  narrow: boolean
): GridColumnVisibilityModel {
  if (!narrow) return {}
  return Object.fromEntries(NARROW_HIDDEN_FIELDS.map((field) => [field, false]))
}

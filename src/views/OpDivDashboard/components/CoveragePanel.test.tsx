import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test-utils/renderWithProviders'
import CoveragePanel from './CoveragePanel'
import type { users } from '@/types'

const makeAdmin = (over: Partial<users>): users => ({
  userid: 'u-admin',
  email: 'ada.lovelace.long.address@example.gov',
  fullname: 'Ada Lovelace With A Very Long Name',
  role: 'OPDIV_ADMIN',
  assignedfismasystems: [],
  assignedopdivids: [7],
  ...over,
})

const renderPanel = (scopedUsers: users[]) =>
  renderWithProviders(
    <CoveragePanel
      scopedUsers={scopedUsers}
      missingIsso={[]}
      missingContact={[]}
      opdivId={7}
      opdivCode="CMS"
      isPending={false}
    />
  )

describe('CoveragePanel admin roster tooltips', () => {
  it('shows the full name in a tooltip when the name line is hovered', async () => {
    const user = userEvent.setup()
    renderPanel([makeAdmin({})])
    await user.hover(screen.getByText('Ada Lovelace With A Very Long Name'))
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Ada Lovelace With A Very Long Name'
    )
  })

  it('shows the full email in a tooltip when the email line is hovered', async () => {
    const user = userEvent.setup()
    renderPanel([makeAdmin({})])
    await user.hover(screen.getByText('ada.lovelace.long.address@example.gov'))
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'ada.lovelace.long.address@example.gov'
    )
  })

  it('falls back to the email on the name line, tooltip included, when there is no name', async () => {
    const user = userEvent.setup()
    renderPanel([makeAdmin({ fullname: '' })])
    // With no name, the email fills both lines.
    const lines = screen.getAllByText('ada.lovelace.long.address@example.gov')
    expect(lines).toHaveLength(2)
    await user.hover(lines[0])
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'ada.lovelace.long.address@example.gov'
    )
  })

  it('no longer puts a native title on the name line', () => {
    renderPanel([makeAdmin({})])
    expect(
      screen.getByText('Ada Lovelace With A Very Long Name')
    ).not.toHaveAttribute('title')
  })
})

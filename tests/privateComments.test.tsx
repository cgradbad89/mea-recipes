// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import PrivateComments from '@/components/PrivateComments'

afterEach(cleanup)
it('keeps comments on a failed removal and hides them after a successful retry', async () => {
  const remove = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
  render(<PrivateComments comments={['Synthetic reader tip']} onDelete={remove} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete source comments' }))
  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.getByText('Synthetic reader tip')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Delete source comments' }))
  await waitFor(() => expect(screen.queryByText('Synthetic reader tip')).toBeNull())
  expect(remove).toHaveBeenCalledTimes(2)
})

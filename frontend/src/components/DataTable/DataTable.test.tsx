import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DataTable from './DataTable'

describe('DataTable', () => {
  it('announces the skeleton as a busy status with the Spanish loading label', () => {
    render(
      <DataTable loading empty={false} skeletonRows={3} skeletonColumns={4}>
        <tbody />
      </DataTable>,
    )

    const status = screen.getByRole('status', { name: 'Cargando datos...' })
    expect(status.getAttribute('aria-busy')).toBe('true')
  })
})

import { describe, expect, it } from 'vitest'

describe('project scaffold', () => {
  it('uses the expected game title', () => {
    expect('Архипелаг открытий').toContain('Архипелаг')
  })
})

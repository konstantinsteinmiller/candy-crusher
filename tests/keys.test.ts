// Pins the literal string values of SAVE_KEYS. These keys are a contract
// with every player's save blob — renaming them strands existing players'
// progress on the old key. `src/keys.ts` is the single source of truth and
// these values must stay byte-identical.

import { describe, expect, it } from 'vitest'
import { SAVE_KEYS } from '@/utils/save/SaveMergePolicy'

describe('SAVE_KEYS values are stable', () => {
  it('MAX_LEVEL key is the literal "candy_max_level"', () => {
    expect(SAVE_KEYS.MAX_LEVEL).toBe('candy_max_level')
  })
  it('COINS key is the literal "candy_coins"', () => {
    expect(SAVE_KEYS.COINS).toBe('candy_coins')
  })
  it('STARS key is the literal "candy_stars"', () => {
    expect(SAVE_KEYS.STARS).toBe('candy_stars')
  })
})

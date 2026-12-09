import { describe, expect, it } from 'vitest'
import { addMonths, dayAfterKey, fullDayName, monthGrid, monthName, monthOf, weekdayNames } from './calendarMonth'

describe('the day calendar', () => {
  it('finds the month a day is in, and the months either side, across a year', () => {
    expect(monthOf('2026-08-02')).toBe('2026-08')
    expect(addMonths('2026-08', 1)).toBe('2026-09')
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-03', -14)).toBe('2025-01')
  })

  it('lays a month out a week to a row from Sunday, with a gap for each weekday before its first', () => {
    // August 1, 2026 is a Saturday.
    const august = monthGrid('2026-08')
    expect(august.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-08-01'])
    expect(august.filter(Boolean)).toHaveLength(31)
    expect(august.at(-1)).toBe('2026-08-31')
    // November 1, 2026 is a Sunday: no gap.
    expect(monthGrid('2026-11')[0]).toBe('2026-11-01')
  })

  it('knows each month’s length, February in a leap year and not', () => {
    expect(monthGrid('2024-02').filter(Boolean)).toHaveLength(29)
    expect(monthGrid('2026-02').filter(Boolean)).toHaveLength(28)
    expect(monthGrid('2026-04').filter(Boolean)).toHaveLength(30)
  })

  it('names months, weekdays and days in the viewer’s language', () => {
    expect(monthName('2026-08', 'en-US')).toBe('August 2026')
    expect(weekdayNames('en-US')).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    expect(fullDayName('2026-08-02', 'en-US')).toBe('Sunday, August 2, 2026')
  })

  describe('moving its focus by key', () => {
    const today = '2026-08-04'

    it('moves a day by ← and →, a week by ↑ and ↓, across months', () => {
      expect(dayAfterKey('2026-08-01', 'ArrowLeft', today)).toBe('2026-07-31')
      expect(dayAfterKey('2026-07-31', 'ArrowRight', today)).toBe('2026-08-01')
      expect(dayAfterKey('2026-08-02', 'ArrowUp', today)).toBe('2026-07-26')
      expect(dayAfterKey('2026-07-26', 'ArrowDown', today)).toBe('2026-08-02')
    })

    it('moves a month by Page Up and Page Down, to the month’s last day where it’s shorter', () => {
      expect(dayAfterKey('2026-07-15', 'PageUp', today)).toBe('2026-06-15')
      expect(dayAfterKey('2026-03-31', 'PageUp', today)).toBe('2026-02-28')
      expect(dayAfterKey('2026-06-15', 'PageDown', today)).toBe('2026-07-15')
    })

    it('stops at today, and takes no other key', () => {
      expect(dayAfterKey('2026-08-02', 'ArrowDown', today)).toBe(today)
      expect(dayAfterKey('2026-07-15', 'PageDown', today)).toBe(today)
      expect(dayAfterKey('2026-08-02', 'Enter', today)).toBeNull()
    })
  })
})

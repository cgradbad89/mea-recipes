import { expect, it } from 'vitest'
import { serializeCsv } from '@/lib/csv'

it('keeps commas, quotes and newlines inside a single literal column', () => {
  expect(serializeCsv([['Title', 'Week'], ['Beans, "two ways"\nwith rice', '']]))
    .toBe('"Title","Week"\r\n"Beans, ""two ways""\nwith rice",""')
})

it.each(['=', '+', '-', '@', '\t', '\r'])('writes the %j prefix as literal text', prefix => {
  expect(serializeCsv([[prefix + 'example']])).toBe('"\'' + prefix + 'example"')
})

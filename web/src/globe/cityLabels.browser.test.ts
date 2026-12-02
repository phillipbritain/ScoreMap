import { expect, it } from 'vitest'
import { loadCityList } from './cityLabels'
import cityList from './cityList.json'

it('fetches the whole city list, an asset of its own, most populous first', async () => {
  const fetched = await loadCityList()
  expect(fetched).toHaveLength(cityList.length)
  expect(fetched[0]).toEqual(cityList[0])
})

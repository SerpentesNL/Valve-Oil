// The History screen's jobs while loads and Moonraker's history notifications cross.
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('./printer', async () => (await import('./test-moonraker')).printerMock)
import { history, loadHistory } from './history'
import { fake, notify, sent } from './test-moonraker'
import type { Job } from '../components/history/logic'

const job = (job_id: string, start_time: number) => ({ job_id, filename: `${job_id}.gcode`, start_time, status: 'completed', end_time: start_time + 10, print_duration: 10, total_duration: 10, filament_used: 0 }) as unknown as Job
const ids = () => history.get().jobs.map((j) => j.job_id)
const answer = (i: number, jobs: Job[]) => sent('server.history.list')[i].resolve({ count: jobs.length, jobs })
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  // history.ts listens from its import, so the fake keeps its handlers.
  fake.calls = []
  history.set({ jobs: [], loaded: false, allLoaded: false, loading: false, totals: null })
})

it('keeps a job Moonraker adds while the list is on its way', async () => {
  const load = loadHistory(100)
  notify('notify_history_changed', { action: 'added', job: job('new', 300) })
  answer(0, [job('b', 200), job('a', 100)])
  await load
  expect(ids()).toEqual(['new', 'b', 'a'])
})

it('drops a job Moonraker deletes while the list is on its way', async () => {
  const load = loadHistory(100)
  notify('notify_history_changed', { action: 'deleted', job: job('b', 200) })
  answer(0, [job('b', 200), job('a', 100)])
  await load
  expect(ids()).toEqual(['a'])
})

it("doesn't let an earlier load's answer cut back Load all", async () => {
  const older = loadHistory(1)
  const all = loadHistory(0)
  answer(1, [job('c', 300), job('b', 200), job('a', 100)])
  await all
  answer(0, [job('c', 300)])
  await older
  await flush()
  expect(ids()).toEqual(['c', 'b', 'a'])
  expect(history.get().allLoaded).toBe(true)
  expect(fake.calls).toHaveLength(2)
})

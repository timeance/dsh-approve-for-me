import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import ApprovalService from '@deepseek-ai/dsh-user-approval'
import PermissionPresetService from '@deepseek-ai/dsh-permission-presets'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import * as sessions from '@deepseek-ai/dsh-session'
import { SessionId, type Session, type SessionEvent, type UserMessage } from '@deepseek-ai/dsh-session'
import { describe, expect, it, onTestFinished } from 'vitest'

import {
  currentPermissionPreset,
  sessionEventAt,
} from '../../src/dsh-compat.ts'

async function setup() {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())

  // DSH 0.3 split the session store from the event API.
  const legacy = (sessions as { default?: Parameters<Context['plugin']>[0] }).default
  let create: (id: SessionId, seed?: readonly SessionEvent[]) => Promise<Session>
  let fork: (source: Session, id: SessionId) => Promise<Session>
  if (legacy) {
    await ctx.plugin(legacy).await()
    await ctx.plugin(SessionProjectionRegistry).await()
    await ctx.plugin(AgentRegistry).await()
    const store = ctx.sessions as unknown as {
      create(id: SessionId, options: { seed: readonly SessionEvent[] }): Session
      fork(source: Session, boundary: undefined, id: SessionId): Session
    }
    create = async (id, seed = []) => store.create(id, { seed })
    fork = async (source, id) => store.fork(source, undefined, id)
    await ctx.plugin(ApprovalService).await()
  } else {
    const kitName = '@deepseek-ai/dsh-agent-loop-testkit'
    const kit = await import(kitName)
    await kit.mountAgentLoopTestDependencies(ctx)
    ctx.provide('approval', { config: { policy: 'ask' } })
    const { buildForkSeed, SessionLogOffset } = sessions as unknown as {
      buildForkSeed(events: readonly SessionEvent[], seq: SessionEvent['seq']): SessionEvent[]
      SessionLogOffset(n: number): number
    }
    create = (id, seed = []) => kit.createLiveSession(ctx, { id, seed })
    fork = async (source, id) => {
      const events = snapshot(source)
      const last = events.at(-1)
      if (!last) throw new Error('Cannot fork a session without a permission event')
      return kit.createLiveSession(ctx, {
        id, meta: { isSeeded: true, parentSession: source.id },
        seed: buildForkSeed(events, last.seq),
        inheritedEventCount: SessionLogOffset(events.length),
      })
    }
  }
  ctx.provide('shell', {
    sandboxMode: 'workspace-write',
    resolve() {
      throw new Error('permission compatibility tests do not execute commands')
    },
    run() {
      throw new Error('permission compatibility tests do not execute commands')
    },
    start() {
      throw new Error('permission compatibility tests do not execute commands')
    },
  })
  await ctx.plugin(PermissionPresetService, {}).await()
  return { ctx, create, fork }
}

function snapshot(session: Session) {
  const reader = session as unknown as { snapshotEvents?: () => readonly SessionEvent[]; events: readonly SessionEvent[] }
  return reader.snapshotEvents?.() ?? reader.events
}

function current(ctx: Context, session: Session): string {
  return currentPermissionPreset(
    ctx,
    session as Parameters<typeof currentPermissionPreset>[1],
  )
}

describe('DSH session compatibility', () => {
  it('reads one real surface event through the active session API', async () => {
    const { create } = await setup()
    const session = await create(SessionId('event-at'))
    const message = {
      id: 'event-message',
      role: 'user',
      source: { kind: 'user' },
      content: [{ type: 'text', text: 'Inspect repository state.' }],
    } as unknown as UserMessage
    const appended = session.append(
      'user/message',
      message,
      { surfaceOp: 'append' },
    )

    expect(sessionEventAt(
      session as Parameters<typeof sessionEventAt>[0],
      appended.seq,
    )).toBe(appended)
  })

  it('uses the real permission projection for new, switched, restored, and forked sessions', async () => {
    const { ctx, create, fork } = await setup()
    const original = await create(SessionId('permission-original'))
    expect(current(ctx, original)).toBe('workspace-write')

    ctx.permissionPresets.set(original, 'danger-full-access')
    expect(current(ctx, original)).toBe('danger-full-access')

    const restored = await create(SessionId('permission-restored'), snapshot(original))
    expect(current(ctx, restored)).toBe('danger-full-access')

    const forked = await fork(original, SessionId('permission-forked'))
    expect(current(ctx, forked)).toBe('danger-full-access')
  })

  it('returns the framework custom preset for a non-target permission bundle', async () => {
    const { ctx, create } = await setup()
    const session = await create(SessionId('permission-custom'))
    session.append('sandbox/mode', { mode: 'read-only' })

    expect(current(ctx, session)).toBe('custom')
  })
})

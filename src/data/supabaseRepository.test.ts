import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseRepository, rowToItemView } from './supabaseRepository';
import { RemovalsUnavailableError } from './repository';
import { cellar, drawer2, meat } from '../test/fixtures';

test('rowToItemView lifts the nested freezer out of the compartment', () => {
  const row = {
    id: 'i1',
    short_code: 'K7F3',
    name: 'Hackfleisch',
    details: null,
    quantity: null,
    weight_g: 500,
    volume_ml: null,
    count: 1,
    count_unit: 'Portion' as const,
    category_id: meat.id,
    compartment_id: drawer2.id,
    frozen_at: '2026-10-18',
    created_at: '2026-10-18T10:00:00Z',
    category: meat,
    compartment: { ...drawer2, freezer: cellar },
  };
  const view = rowToItemView(row);
  expect(view.freezer).toEqual(cellar);
  expect(view.compartment).toEqual(drawer2);
  expect(view.category).toEqual(meat);
  expect(view.short_code).toBe('K7F3');
});

describe('subscribeItems', () => {
  function fakeClient() {
    const topics: string[] = [];
    const statusCallbacks: ((status: string) => void)[] = [];
    const channel = {
      on: () => channel,
      subscribe: (cb: (status: string) => void) => {
        statusCallbacks.push(cb);
        return channel;
      },
    };
    const client = {
      channel: (topic: string) => {
        topics.push(topic);
        return channel;
      },
      removeChannel: vi.fn(),
    };
    return { client: client as unknown as SupabaseClient, topics, statusCallbacks };
  }

  test('uses a fresh channel per subscription', () => {
    const { client, topics } = fakeClient();
    const repo = createSupabaseRepository(client);
    repo.subscribeItems(() => undefined)();
    repo.subscribeItems(() => undefined);
    expect(new Set(topics).size).toBe(2);
  });

  test('notifies on (re)subscription so missed events are reloaded', () => {
    const { client, statusCallbacks } = fakeClient();
    const onChange = vi.fn();
    createSupabaseRepository(client).subscribeItems(onChange);
    statusCallbacks[0]('SUBSCRIBED');
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('households', () => {
  type Result = { data: unknown; error: { message: string } | null };

  function fakeClient(
    opts: { rpcResult?: Result; tables?: Record<string, unknown>; user?: unknown; authError?: { message: string } } = {},
  ) {
    const rpcCalls: [string, unknown][] = [];
    const tables = opts.tables ?? {};
    const client = {
      rpc: (fn: string, args: unknown) => {
        rpcCalls.push([fn, args]);
        return Promise.resolve(opts.rpcResult ?? { data: null, error: null });
      },
      auth: {
        getUser: () => Promise.resolve({ data: { user: opts.user ?? null }, error: opts.authError ?? null }),
      },
      from: (table: string) => {
        const result = { data: tables[table] ?? null, error: null };
        const builder: Record<string, unknown> = {
          select: () => builder,
          eq: () => builder,
          in: () => builder,
          order: () => builder,
          maybeSingle: () => Promise.resolve(result),
          then: (res: (v: unknown) => unknown) => Promise.resolve(result).then(res),
        };
        return builder;
      },
    };
    return { client: client as unknown as SupabaseClient, rpcCalls };
  }

  test('createHousehold calls the RPC with the SQL parameter name', async () => {
    const { client, rpcCalls } = fakeClient({ rpcResult: { data: { id: 'h1', name: 'Müller' }, error: null } });
    const h = await createSupabaseRepository(client).createHousehold('Müller');
    expect(rpcCalls).toEqual([['create_household', { name: 'Müller' }]]);
    expect(h).toEqual({ id: 'h1', name: 'Müller' });
  });

  test('setActiveHousehold(null) passes null', async () => {
    const { client, rpcCalls } = fakeClient();
    await createSupabaseRepository(client).setActiveHousehold(null);
    expect(rpcCalls).toEqual([['set_active_household', { household_id: null }]]);
  });

  test('setMemberHousehold, renameHousehold, deleteHousehold use SQL parameter names', async () => {
    const { client, rpcCalls } = fakeClient();
    const repo = createSupabaseRepository(client);
    await repo.setMemberHousehold('u1', 'h1');
    await repo.renameHousehold('h1', 'Neu');
    await repo.deleteHousehold('h1');
    expect(rpcCalls).toEqual([
      ['set_member_household', { user_id: 'u1', household_id: 'h1' }],
      ['rename_household', { id: 'h1', name: 'Neu' }],
      ['delete_household', { id: 'h1' }],
    ]);
  });

  test('database errors reach the caller verbatim', async () => {
    const message = 'Haushalt kann nicht gelöscht werden: noch Mitglieder';
    const { client } = fakeClient({ rpcResult: { data: null, error: { message } } });
    await expect(createSupabaseRepository(client).deleteHousehold('h1')).rejects.toThrow(
      new Error(message),
    );
  });

  const households = [
    { id: 'h1', name: 'Müller' },
    { id: 'h2', name: 'Schmidt' },
  ];

  test('getProfile: member sees own household as active', async () => {
    const { client } = fakeClient({
      user: { id: 'u1' },
      tables: {
        profiles: { user_id: 'u1', email: 'a@x.de', household_id: 'h1', active_household_id: 'h2', is_admin: false },
        households,
      },
    });
    expect(await createSupabaseRepository(client).getProfile()).toEqual({
      userId: 'u1',
      email: 'a@x.de',
      isAdmin: false,
      household: households[0],
      activeHousehold: households[0],
    });
  });

  test('getProfile: admin with active household uses it', async () => {
    const { client } = fakeClient({
      user: { id: 'u1' },
      tables: {
        profiles: { user_id: 'u1', email: 'a@x.de', household_id: 'h1', active_household_id: 'h2', is_admin: true },
        households,
      },
    });
    const p = await createSupabaseRepository(client).getProfile();
    expect(p?.household).toEqual(households[0]);
    expect(p?.activeHousehold).toEqual(households[1]);
  });

  test('getProfile: getUser returns an error -> rejects instead of null', async () => {
    const { client } = fakeClient({ authError: { message: 'network' } });
    await expect(createSupabaseRepository(client).getProfile()).rejects.toThrow();
  });

  test('getProfile: null when not signed in', async () => {
    const { client } = fakeClient();
    expect(await createSupabaseRepository(client).getProfile()).toBeNull();
  });
});

describe('listRemovals', () => {
  function clientFailingWith(code: string) {
    const result = { data: null, error: { code, message: 'failed', details: '', hint: '' } };
    const builder: Record<string, unknown> = {
      select: () => builder,
      order: () => builder,
      range: () => builder,
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej),
    };
    return { from: () => builder } as unknown as SupabaseClient;
  }

  test('maps a missing table to RemovalsUnavailableError', async () => {
    for (const code of ['PGRST205', '42P01']) {
      await expect(createSupabaseRepository(clientFailingWith(code)).listRemovals()).rejects.toBeInstanceOf(
        RemovalsUnavailableError,
      );
    }
  });

  test('reads the whole log in pages, past the 1000 rows a response may hold', async () => {
    const ranges: [number, number][] = [];
    const row = (i: number) => ({ id: `r${i}`, removed_at: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}Z` });
    const client = {
      from: () => {
        let range: [number, number] = [0, 0];
        const builder: Record<string, unknown> = {
          select: () => builder,
          order: () => builder,
          range: (from: number, to: number) => {
            range = [from, to];
            ranges.push(range);
            return builder;
          },
          then: (res: (v: unknown) => unknown) => {
            const total = 1003;
            const data = Array.from({ length: Math.max(0, Math.min(range[1], total - 1) - range[0] + 1) }, (_, i) => row(range[0] + i));
            return Promise.resolve({ data, error: null }).then(res);
          },
        };
        return builder;
      },
    } as unknown as SupabaseClient;
    const removals = await createSupabaseRepository(client).listRemovals();
    expect(removals).toHaveLength(1003);
    expect(ranges).toEqual([[0, 999], [1000, 1999]]);
  });

  test('passes other errors on', async () => {
    const error = await createSupabaseRepository(clientFailingWith('500')).listRemovals().catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(RemovalsUnavailableError);
    expect(error).toMatchObject({ code: '500' });
  });
});

describe('suggestions', () => {
  type Rows = Record<string, unknown>[];
  type Failure = { code: string };
  /** Answers each table with its rows, or fails it with an error code. */
  function fakeClient(tables: Record<string, Rows | Failure>) {
    return {
      from: (table: string) => {
        let range: [number, number] = [0, Infinity];
        const builder: Record<string, unknown> = {
          select: () => builder,
          not: () => builder,
          order: () => builder,
          range: (from: number, to: number) => {
            range = [from, to];
            return builder;
          },
          then: (res: (v: unknown) => unknown) => {
            const answer = tables[table];
            const result = Array.isArray(answer)
              ? { data: answer.slice(range[0], range[1] + 1), error: null }
              : { data: null, error: { ...answer, message: 'failed', details: '', hint: '' } };
            return Promise.resolve(result).then(res);
          },
        };
        return builder;
      },
    } as unknown as SupabaseClient;
  }

  test('names and details come from the stock and the withdrawal log', async () => {
    const repo = createSupabaseRepository(
      fakeClient({
        items: [{ name: 'Erbsen', details: 'Bio' }],
        removals: [
          { name: 'Zucchini', details: 'aus dem Garten' },
          { name: 'Erbsen', details: null },
        ],
      }),
    );
    expect(await repo.listItemNames()).toEqual(['Erbsen', 'Zucchini']);
    expect(await repo.listItemDetails()).toEqual(['aus dem Garten', 'Bio']);
  });

  test('without the log (0003) or its details column (0004) only the stock counts', async () => {
    for (const code of ['PGRST205', '42P01', '42703', 'PGRST204']) {
      const repo = createSupabaseRepository(fakeClient({ items: [{ name: 'Erbsen', details: 'Bio' }], removals: { code } }));
      expect(await repo.listItemNames()).toEqual(['Erbsen']);
      expect(await repo.listItemDetails()).toEqual(['Bio']);
    }
  });

  test('other errors are passed on', async () => {
    const repo = createSupabaseRepository(fakeClient({ items: [], removals: { code: '500' } }));
    await expect(repo.listItemNames()).rejects.toMatchObject({ code: '500' });
  });
});

describe('listQuantityDefaults', () => {
  function fake(tables: Record<string, Record<string, unknown>[] | { code: string }>) {
    return {
      from: (table: string) => {
        let range: [number, number] = [0, Infinity];
        const builder: Record<string, unknown> = {
          select: () => builder,
          order: () => builder,
          range: (from: number, to: number) => {
            range = [from, to];
            return builder;
          },
          then: (res: (v: unknown) => unknown) => {
            const answer = tables[table];
            const result = Array.isArray(answer)
              ? { data: answer.slice(range[0], range[1] + 1), error: null }
              : { data: null, error: { ...answer, message: 'failed', details: '', hint: '' } };
            return Promise.resolve(result).then(res);
          },
        };
        return builder;
      },
    } as unknown as SupabaseClient;
  }
  const row = (name: string, frozen_at: string, patch: Record<string, unknown>) => ({
    name, frozen_at, weight_g: null, volume_ml: null, count_unit: null, ...patch,
  });

  test('combines stock and withdrawals', async () => {
    const repo = createSupabaseRepository(
      fake({
        items: [row('Fischfond', '2026-01-01', { weight_g: 300 })],
        removals: [row('Fischfond', '2026-02-01', { volume_ml: 500, count_unit: 'Glas' })],
      }),
    );
    expect(await repo.listQuantityDefaults()).toEqual([{ name: 'fischfond', measure: 'volume', count_unit: 'Glas' }]);
  });

  test('without the log or its columns only the stock counts', async () => {
    for (const code of ['PGRST205', '42P01', '42703', 'PGRST204']) {
      const repo = createSupabaseRepository(fake({ items: [row('Erbsen', '2026-01-01', { weight_g: 750 })], removals: { code } }));
      expect(await repo.listQuantityDefaults()).toEqual([{ name: 'erbsen', measure: 'weight', count_unit: null }]);
    }
  });
});

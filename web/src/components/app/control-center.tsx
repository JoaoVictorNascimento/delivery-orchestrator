/** The live state and the commands, shared by every screen. */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ApiError, Command, ScenarioId, StateSnapshot } from '../../../../src/server/api.js';
import { connect, type ConnectionStatus } from '../../lib/connection.js';
import { isLocked, pruneLocks, type Target, targetOf } from '../../lib/decided.js';

const TOKEN_KEY = 'delivery-token';

/** The server prints a link with the token in the fragment; keep it for this tab only. */
function takeToken(): string {
  const fromLink = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (fromLink) {
    sessionStorage.setItem(TOKEN_KEY, fromLink);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return sessionStorage.getItem(TOKEN_KEY) ?? '';
}

export type CommandOutcome =
  | { readonly kind: 'done'; readonly id?: string }
  | { readonly kind: 'conflict'; readonly message?: string }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'failed'; readonly message: string };

interface ControlCenterValue {
  readonly snapshot: StateSnapshot | undefined;
  readonly status: ConnectionStatus;
  readonly receivedAt: number | undefined;
  /** Decisions are only offered on state known to be current. */
  readonly canDecide: boolean;
  /** True once a decision on this was accepted, until the state shows its effect. */
  readonly decided: (target: Target) => boolean;
  readonly outcome: CommandOutcome | undefined;
  readonly sending: boolean;
  readonly dismissOutcome: () => void;
  readonly send: (deliveryId: string, command: Command) => Promise<CommandOutcome>;
  readonly start: (scenario: ScenarioId) => Promise<CommandOutcome>;
}

const Context = createContext<ControlCenterValue | undefined>(undefined);

export function useControlCenter(): ControlCenterValue {
  const value = useContext(Context);
  if (!value) throw new Error('ControlCenterProvider is missing');
  return value;
}

export function ControlCenterProvider({ children }: { children: ReactNode }) {
  const [token] = useState(takeToken);
  const [snapshot, setSnapshot] = useState<StateSnapshot>();
  const [receivedAt, setReceivedAt] = useState<number>();
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [outcome, setOutcome] = useState<CommandOutcome>();
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const [locks, setLocks] = useState<readonly Target[]>([]);

  useEffect(
    () =>
      connect({
        token,
        onStatus: setStatus,
        onState(next) {
          setSnapshot(next);
          setLocks((current) => pruneLocks(current, next));
          setReceivedAt(Date.now());
        },
      }),
    [token],
  );

  const post = useCallback(
    async (path: string, body: unknown, target?: Target): Promise<CommandOutcome> => {
      // One submission at a time, so a double click cannot send twice.
      if (inFlight.current) return { kind: 'failed', message: 'another command is being sent' };
      inFlight.current = true;
      setSending(true);
      setOutcome(undefined);
      let result: CommandOutcome;
      try {
        const response = await fetch(path, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (response.ok) {
          if (target) setLocks((current) => [...current, target]);
          result = { kind: 'done', ...(response.status === 201 ? ((await response.json()) as { id: string }) : {}) };
        } else if (response.status === 409) {
          const { message } = (await response.json().catch(() => ({}))) as Partial<ApiError>;
          result = { kind: 'conflict', ...(message ? { message } : {}) };
        } else {
          result = { kind: 'failed', message: ((await response.json()) as ApiError).message };
        }
      } catch {
        result = { kind: 'unknown' };
      }
      inFlight.current = false;
      setSending(false);
      setOutcome(result);
      return result;
    },
    [token],
  );

  const value = useMemo<ControlCenterValue>(
    () => ({
      snapshot,
      status,
      receivedAt,
      canDecide: status === 'live' && !sending,
      outcome,
      sending,
      dismissOutcome: () => setOutcome(undefined),
      decided: (target) => isLocked(locks, target),
      send: (deliveryId, command) => {
        const { type, ...body } = command;
        return post(`/api/deliveries/${encodeURIComponent(deliveryId)}/${type}`, body, targetOf(deliveryId, command));
      },
      start: (scenario) => post('/api/deliveries', { scenario }),
    }),
    [snapshot, status, receivedAt, outcome, sending, locks, post],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

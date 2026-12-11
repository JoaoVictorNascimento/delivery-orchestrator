import { cn } from 'cn';
import {
  Ban,
  CheckCircle2,
  CircleDashed,
  CirclePause,
  Eye,
  GitMerge,
  LoaderCircle,
  type LucideIcon,
  OctagonAlert,
  Unplug,
  UserRound,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DeliveryDto } from '../../../../src/server/api.js';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { enUS } from '../../i18n/en-US.js';
import { useControlCenter } from './control-center.js';

type ShownState = DeliveryDto['state'] | 'Interrupted';

/** Status is always icon plus text, never colour alone (NFR-08). */
const STATE_STYLE: Record<ShownState, [LucideIcon, string]> = {
  Created: [CircleDashed, 'text-muted-foreground'],
  Active: [LoaderCircle, 'text-foreground'],
  AwaitingHuman: [UserRound, 'text-warning'],
  Monitoring: [Eye, 'text-foreground'],
  MergeReady: [GitMerge, 'text-success'],
  Paused: [CirclePause, 'text-warning'],
  Blocked: [OctagonAlert, 'text-destructive'],
  Completed: [CheckCircle2, 'text-success'],
  Cancelled: [Ban, 'text-muted-foreground'],
  Interrupted: [Unplug, 'text-destructive'],
};

export const shownState = (delivery: DeliveryDto): ShownState =>
  delivery.interrupted && delivery.state === 'Active' ? 'Interrupted' : delivery.state;

export function StateLabel({ delivery }: { delivery: DeliveryDto }) {
  const { t } = useTranslation();
  const state = shownState(delivery);
  const [Icon, color] = STATE_STYLE[state];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap', color)}>
      <Icon aria-hidden className="size-3.5" />
      {t(`state.${state}`)}
    </span>
  );
}

export function useEventLabel() {
  const { t } = useTranslation();
  return (type: string) =>
    type in enUS.event ? t(`event.${type as keyof typeof enUS.event}`, { type }) : t('event.unknown', { type });
}

export function PageHeader(props: { eyebrow: string; title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-muted-foreground text-xs font-semibold tracking-widest uppercase">{props.eyebrow}</p>
        <h1 className="my-1 text-2xl font-semibold tracking-tight break-words">{props.title}</h1>
        {props.subtitle && <div className="text-muted-foreground text-sm">{props.subtitle}</div>}
      </div>
      {props.children}
    </div>
  );
}

export function Fact({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className={cn('text-sm font-medium break-words', mono && 'font-mono text-xs break-all')}>{children}</dd>
    </div>
  );
}

export function CancelButton({ delivery }: { delivery: DeliveryDto }) {
  const { t } = useTranslation();
  const { send, canDecide, decided } = useControlCenter();
  // The revision seen when the dialog opened: a change meanwhile refuses the command.
  const [revision, setRevision] = useState<number>();
  return (
    <>
      <Button
        variant="destructive"
        disabled={!canDecide || decided({ deliveryId: delivery.id, revision: delivery.revision })}
        onClick={() => setRevision(delivery.revision)}>
        {t('cancel.button')}
      </Button>
      <AlertDialog open={revision !== undefined} onOpenChange={(open) => !open && setRevision(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('cancel.title', { id: delivery.id })}</AlertDialogTitle>
            <AlertDialogDescription>{t('cancel.body')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('cancel.keep')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!canDecide || decided({ deliveryId: delivery.id, revision: revision! })}
              onClick={() => void send(delivery.id, { type: 'cancel', revision: revision! })}
            >
              {t('cancel.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

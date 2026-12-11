import { cn } from 'cn';
import { Check, Circle, LoaderCircle, type LucideIcon, OctagonAlert, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { DeliveryDto } from '../../../src/server/api.js';
import { CancelButton, Fact, PageHeader, StateLabel, useEventLabel } from '../components/app/common.js';
import { useControlCenter } from '../components/app/control-center.js';
import { formatDateTime } from '../i18n/index.js';
import { actionItems, currentStage, isOpen, type Phase, PHASES, type Stage, type StageStatus, stageStatus } from '../lib/model.js';

const STATUS_STYLE: Record<StageStatus, [LucideIcon, string]> = {
  done: [Check, 'text-success'],
  current: [LoaderCircle, 'text-foreground'],
  'needs-you': [UserRound, 'text-warning'],
  blocked: [OctagonAlert, 'text-destructive'],
  'not-reached': [Circle, 'text-muted-foreground'],
};

const STAGE_EVENTS: Record<Stage, readonly string[]> = {
  prepare: ['DeliveryStarted', 'DeliveryBlocked', 'ReconciliationStarted'],
  target: ['TargetSelected'],
  publication: ['PublicationConfirmed', 'DeliveryBlocked'],
  monitoring: ['MonitoringResumed', 'DeliveryPaused', 'DeliveryResumed', 'MergeReadinessInvalidated'],
  correction: ['CorrectionStarted', 'ExistingChangesKept', 'CorrectionLimitReached', 'CorrectionLimitExtended'],
  validation: ['FunctionalApprovalGranted', 'FunctionalApprovalRejected', 'ApprovalInvalidated'],
  republication: ['PublicationConfirmed'],
  ready: ['DeliveryMarkedMergeReady', 'MergeReadinessInvalidated'],
  completed: ['DeliveryCompleted'],
};

function Events({ events }: { events: DeliveryDto['events'] }) {
  const eventLabel = useEventLabel();
  return (
    <ol className="divide-y">
      {events.map((event, index) => (
        <li key={index} className="py-2">
          <p className="text-sm font-medium">{eventLabel(event.type)}</p>
          {/* Source text is evidence and is shown as recorded. */}
          {event.detail && <p className="text-muted-foreground font-mono text-xs break-all">{event.detail}</p>}
          <time className="text-muted-foreground text-xs">{formatDateTime(event.at)}</time>
        </li>
      ))}
    </ol>
  );
}

/** Phases and steps as buttons: the keyboard list and the picture are the same thing. */
function Workflow({ delivery }: { delivery: DeliveryDto }) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<Stage>();
  const selected = chosen ?? currentStage(delivery) ?? 'prepare';
  const related = delivery.events.filter((event) => STAGE_EVENTS[selected].includes(event.type)).slice(-4).reverse();

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <Card>
        <CardContent className="flex flex-col gap-4">
          {(Object.keys(PHASES) as Phase[]).map((phase) => (
            <section key={phase} aria-label={t(`phase.${phase}`)}>
              <h3 className="text-muted-foreground mb-2 text-xs font-semibold tracking-widest uppercase">
                {t(`phase.${phase}`)}
              </h3>
              <ol className="grid gap-2 sm:grid-cols-3">
                {PHASES[phase].map((stage) => {
                  const status = stageStatus(delivery, stage);
                  const [Icon, color] = STATUS_STYLE[status];
                  return (
                    <li key={stage}>
                      <button
                        type="button"
                        aria-pressed={selected === stage}
                        aria-current={currentStage(delivery) === stage ? 'step' : undefined}
                        onClick={() => setChosen(stage)}
                        className={cn(
                          'hover:bg-muted flex h-full w-full items-start gap-2 rounded-lg border p-3 text-left',
                          currentStage(delivery) === stage && 'border-primary border-2',
                          selected === stage && 'bg-muted',
                        )}
                      >
                        <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', color)} />
                        <span>
                          <span className="block text-sm font-semibold">{t(`stage.${stage}`)}</span>
                          <span className="text-muted-foreground block text-xs">{t(`stageState.${status}`)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <p className="text-muted-foreground text-xs font-semibold tracking-widest uppercase">{t('details.inspector')}</p>
          <CardTitle>
            <h3>{t(`stage.${selected}`)}</h3>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <dl>
            <Fact label={t('details.stageStatus')}>{t(`stageState.${stageStatus(delivery, selected)}`)}</Fact>
          </dl>
          <div>
            <p className="text-muted-foreground text-xs">{t('details.stageEvents')}</p>
            {related.length === 0 ? <p className="text-sm">{t('details.stageNoEvents')}</p> : <Events events={related} />}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Validations({ delivery }: { delivery: DeliveryDto }) {
  const { t } = useTranslation();
  const { readiness } = delivery;
  if (!readiness) return <p className="text-muted-foreground text-sm">{t('details.readinessNone')}</p>;
  const lists = [
    [t('details.blockers'), readiness.blockers, t('details.noBlockers')],
    [t('details.warnings'), readiness.warnings, t('details.noWarnings')],
  ] as const;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {lists.map(([title, items, empty]) => (
        <Card key={title}>
          <CardHeader>
            <CardTitle>
              <h3>{title}</h3>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <p className="text-muted-foreground text-sm">{empty}</p>
            ) : (
              <ul className="list-disc pl-4 text-sm">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function DeliveryDetails() {
  const { t } = useTranslation();
  const { id } = useParams();
  const justStarted = (useLocation().state as { justStarted?: boolean } | null)?.justStarted;
  const { snapshot } = useControlCenter();
  const delivery = snapshot?.deliveries.find((candidate) => candidate.id === id);
  if (!delivery) {
    // The answer to the start can arrive before the state that includes it.
    if (justStarted) return <p role="status">{t('details.arriving')}</p>;
    return (
      <p>
        {t('details.notFound')}{' '}
        <Link to="/" className="underline">
          {t('details.back')}
        </Link>
      </p>
    );
  }
  const item = actionItems([delivery])[0];
  const none = t('details.none');

  return (
    <>
      <PageHeader eyebrow={t('details.eyebrow')} title={delivery.id} subtitle={<StateLabel delivery={delivery} />}>
        {isOpen(delivery) && delivery.commandable && <CancelButton delivery={delivery} />}
      </PageHeader>

      {!delivery.commandable && <p className="mb-4 text-sm">{t('details.readOnly')}</p>}
      {item && (
        <Alert className="mb-4">
          <UserRound aria-hidden />
          <AlertTitle>{t(item.required ? 'details.decisionTitle' : 'details.optionalTitle')}</AlertTitle>
          <AlertDescription>
            <p>{t(`actions.kind.${item.kind}`)}</p>
            <Button asChild size="sm" className="mt-2">
              <Link to={`/actions/${item.id}`} className="no-underline!">
                {t('details.decide')}
              </Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {delivery.reason && (
        <Alert className="mb-4">
          <OctagonAlert aria-hidden />
          <AlertTitle>{t('details.reason')}</AlertTitle>
          <AlertDescription className="break-all">{delivery.reason}</AlertDescription>
        </Alert>
      )}
      {delivery.state === 'MergeReady' && <p className="mb-4 text-sm">{t('details.mergeNote')}</p>}

      <Card className="mb-5">
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Fact label={t('details.project')}>{delivery.projectId}</Fact>
            <Fact label={t('details.scenario')}>{t(`scenario.${delivery.scenario ?? 'none'}`)}</Fact>
            <Fact label={t('details.source')} mono>
              {delivery.mergeRequest?.sourceBranch ?? none}
            </Fact>
            <Fact label={t('details.target')} mono>
              {delivery.target ?? none}
            </Fact>
            {/* The synthetic address does not resolve, so it is not a link. */}
            <Fact label={t('details.mergeRequest')} mono>
              {delivery.mergeRequest ? `!${delivery.mergeRequest.iid} ${delivery.mergeRequest.url}` : none}
            </Fact>
            <Fact label={t('details.published')} mono>
              {delivery.publishedRevision ?? none}
            </Fact>
            <Fact label={t('details.cycle')}>{delivery.cycle}</Fact>
            <Fact label={t('details.readiness')}>
              {delivery.readiness ? t(`readiness.${delivery.readiness.result}`) : none}
            </Fact>
          </dl>
        </CardContent>
      </Card>

      <Tabs defaultValue="workflow">
        <TabsList>
          <TabsTrigger value="workflow">{t('details.tabs.workflow')}</TabsTrigger>
          <TabsTrigger value="activity">{t('details.tabs.activity')}</TabsTrigger>
          <TabsTrigger value="validations">{t('details.tabs.validations')}</TabsTrigger>
        </TabsList>
        <TabsContent value="workflow">
          <Workflow key={delivery.id} delivery={delivery} />
        </TabsContent>
        <TabsContent value="activity">
          <Card>
            <CardContent>
              <Events events={[...delivery.events].reverse()} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="validations">
          <Validations delivery={delivery} />
        </TabsContent>
      </Tabs>
    </>
  );
}

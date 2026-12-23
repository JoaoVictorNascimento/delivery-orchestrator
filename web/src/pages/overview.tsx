import { cn } from 'cn';
import { ChevronRight, Play } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SCENARIO_IDS, type ScenarioId } from '../../../src/adapters/fake/scenario-ids.js';
import type { DeliveryDto } from '../../../src/server/api.js';
import { PageHeader, shownState, StateLabel, useEventLabel } from '../components/app/common.js';
import { useControlCenter } from '../components/app/control-center.js';
import { formatDateTime } from '../i18n/index.js';
import { actionItems, isOpen, lastEventAt } from '../lib/model.js';

const FILTERS = ['all', 'open', 'attention', 'ready', 'blocked'] as const;
type Filter = (typeof FILTERS)[number];

function StartDelivery() {
  const { t } = useTranslation();
  const { start, canDecide, snapshot } = useControlCenter();
  const navigate = useNavigate();
  const [scenario, setScenario] = useState<ScenarioId>('feedback');
  // Real deliveries are started from the command line, not from the browser.
  if (snapshot?.simulated === false) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={scenario} onValueChange={(value) => setScenario(value as ScenarioId)}>
        <SelectTrigger aria-label={t('scenario.label')} className="w-64 max-w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SCENARIO_IDS.map((id) => (
            <SelectItem key={id} value={id}>
              {t(`scenario.${id}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        disabled={!canDecide}
        onClick={() =>
          void start(scenario).then((outcome) => {
            if (outcome.kind === 'done' && outcome.id) void navigate(`/deliveries/${outcome.id}`, { state: { justStarted: true } });
          })
        }
      >
        <Play aria-hidden />
        {t('overview.start')}
      </Button>
    </div>
  );
}

export function DeliveryList({ deliveries, empty }: { deliveries: readonly DeliveryDto[]; empty: string }) {
  const { t } = useTranslation();
  if (deliveries.length === 0) return <p className="text-muted-foreground p-4 text-sm">{empty}</p>;
  return (
    <ul className="divide-y">
      {deliveries.map((delivery) => (
        <li key={delivery.id}>
          <Link to={`/deliveries/${delivery.id}`} className="hover:bg-muted flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-mono text-sm font-semibold">{delivery.id}</span>
              <span className="text-muted-foreground block text-xs">
                {t(`scenario.${delivery.scenario ?? 'none'}`)} ·{' '}
                {delivery.target ? t('overview.target', { target: delivery.target }) : t('overview.noTarget')} ·{' '}
                {t('overview.cycle', { cycle: delivery.cycle })}
              </span>
            </span>
            <span className="text-right">
              <StateLabel delivery={delivery} />
              <span className="text-muted-foreground block text-xs max-sm:sr-only">
                {formatDateTime(lastEventAt(delivery))}
              </span>
            </span>
            <ChevronRight aria-hidden className="text-muted-foreground size-4" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Overview({ registry = false }: { registry?: boolean }) {
  const { t } = useTranslation();
  const eventLabel = useEventLabel();
  const { snapshot } = useControlCenter();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const deliveries = [...(snapshot?.deliveries ?? [])].sort((a, b) => lastEventAt(b) - lastEventAt(a));
  const pending = actionItems(deliveries).filter((item) => item.required);
  const waiting = new Set(pending.map((item) => item.delivery.id));

  const matches: Record<Filter, (delivery: DeliveryDto) => boolean> = {
    all: () => true,
    open: isOpen,
    attention: (d) => waiting.has(d.id),
    ready: (d) => d.state === 'MergeReady' || d.state === 'Completed',
    blocked: (d) => d.state === 'Blocked' || d.interrupted,
  };
  const label = { all: t('overview.all'), open: t('overview.open'), attention: t('overview.attention'), ready: t('overview.ready'), blocked: t('overview.blocked') };
  const needle = query.trim().toLowerCase();
  const shown = deliveries.filter(
    (d) =>
      matches[filter](d) &&
      [d.id, d.target ?? '', d.mergeRequest?.sourceBranch ?? '', t(`state.${shownState(d)}`)]
        .join(' ')
        .toLowerCase()
        .includes(needle),
  );
  const activity = deliveries
    .flatMap((d) => d.events.map((event, index) => ({ ...event, deliveryId: d.id, key: `${d.id}:${index}` })))
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);

  return (
    <>
      {registry ? (
        <PageHeader eyebrow={t('overview.eyebrow')} title={t('overview.list')}>
          <StartDelivery />
        </PageHeader>
      ) : (
        <>
          <PageHeader eyebrow={t('overview.eyebrow')} title={t('overview.title')} subtitle={t('overview.subtitle')}>
            <StartDelivery />
          </PageHeader>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(['open', 'attention', 'ready', 'blocked'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(filter === key ? 'all' : key)}
                className={cn(
                  'bg-card hover:bg-muted rounded-xl border p-4 text-left',
                  filter === key && 'border-primary ring-primary ring-1',
                )}
              >
                <span className="text-muted-foreground block text-sm">{label[key]}</span>
                <span className="text-3xl font-semibold tabular-nums">{deliveries.filter(matches[key]).length}</span>
              </button>
            ))}
          </div>
          <Card className="mb-5">
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">{t(pending.length ? 'overview.attentionTitle' : 'overview.calmTitle')}</h2>
                <p className="text-muted-foreground text-sm">
                  {pending.length === 0 ? t('overview.attentionNone') : t('overview.attentionBody', { count: pending.length })}
                </p>
              </div>
              {pending.length > 0 && (
                <Button asChild>
                  <Link to="/actions">{t('overview.review')}</Link>
                </Button>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <div className={cn('grid items-start gap-5', !registry && 'lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]')}>
        <Card className="gap-0 pb-0">
          <CardHeader className="gap-3 pb-3">
            <CardTitle className="flex justify-between">
              <h2>{t('overview.list')}</h2>
              <span className="text-muted-foreground text-xs font-normal">
                {t('overview.count', { count: shown.length })}
              </span>
            </CardTitle>
            <Input aria-label={t('overview.search')} placeholder={t('overview.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
            <div role="group" aria-label={t('overview.filterLabel')} className="flex flex-wrap gap-1">
              {FILTERS.map((key) => (
                <Button key={key} size="xs" variant={filter === key ? 'secondary' : 'ghost'} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {label[key]}
                </Button>
              ))}
            </div>
          </CardHeader>
          <div className="border-t">
            <DeliveryList deliveries={shown} empty={deliveries.length === 0 ? `${t('overview.emptyTitle')}. ${t('overview.emptyBody')}` : t('overview.noMatch')} />
          </div>
        </Card>
        {!registry && (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>{t('overview.activity')}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {activity.length === 0 && <p className="text-muted-foreground text-sm">{t('overview.activityNone')}</p>}
              <ol className="divide-y">
                {activity.map((event) => (
                  <li key={event.key} className="py-2 text-sm">
                    {eventLabel(event.type)}{' '}
                    <Link to={`/deliveries/${event.deliveryId}`} className="font-mono text-xs underline">
                      {event.deliveryId}
                    </Link>
                    <time className="text-muted-foreground block text-xs">{formatDateTime(event.at)}</time>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}

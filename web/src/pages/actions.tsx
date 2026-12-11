import { cn } from 'cn';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { FEEDBACK_MAX_LENGTH } from '../../../src/server/api.js';
import { CancelButton, Fact, PageHeader, StateLabel, useEventLabel } from '../components/app/common.js';
import { useControlCenter } from '../components/app/control-center.js';
import { formatDateTime } from '../i18n/index.js';
import { type ActionItem, actionItems, correctionContext, decisions } from '../lib/model.js';

function SelectTarget({ item }: { item: ActionItem }) {
  const { t } = useTranslation();
  const { send, canDecide, decided } = useControlCenter();
  const [branch, setBranch] = useState('');
  const request = item.delivery.pendingRequest;
  if (request?.kind !== 'select-target') return null;
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-semibold">{t('actions.branches')}</legend>
      <RadioGroup value={branch} onValueChange={setBranch}>
        {request.options.map((option) => (
          <Label key={option} className="flex items-center gap-2 font-mono">
            <RadioGroupItem value={option} />
            {option}
          </Label>
        ))}
      </RadioGroup>
      <Button
        className="self-start"
        disabled={!canDecide || !branch || decided({ deliveryId: item.delivery.id, requestId: request.id })}
        onClick={() => void send(item.delivery.id, { type: 'select-target', requestId: request.id, branch })}
      >
        {t('actions.confirmTarget')}
      </Button>
    </fieldset>
  );
}

function ValidateCorrection({ item }: { item: ActionItem }) {
  const { t } = useTranslation();
  const { send, canDecide, decided } = useControlCenter();
  const [checked, setChecked] = useState({ tested: false, reviewed: false });
  const [feedback, setFeedback] = useState('');
  const request = item.delivery.pendingRequest;
  if (request?.kind !== 'validate-correction') return null;
  const { binding } = request;
  const context = correctionContext(item.delivery);
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-3">
        <Fact label={t('actions.content')} mono>
          {binding.contentId}
        </Fact>
        <Fact label={t('actions.base')} mono>
          {binding.baseRevision}
        </Fact>
        <Fact label={t('actions.target')} mono>
          {binding.target}
        </Fact>
        <Fact label={t('actions.cycle')}>{binding.cycle}</Fact>
      </dl>
      <p className="text-success flex items-center gap-2 text-sm">
        <Check aria-hidden className="size-4" />
        {t('actions.checks')}
      </p>
      {context.findings && (
        <dl>
          <Fact label={t('actions.findings')}>{context.findings}</Fact>
        </dl>
      )}
      {context.feedback.length > 0 && (
        <div>
          <p className="text-muted-foreground text-xs">{t('actions.previousFeedback')}</p>
          <ul className="list-disc pl-4 text-sm break-all">
            {context.feedback.map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
        </div>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">{t('actions.checklist')}</legend>
        {(['tested', 'reviewed'] as const).map((key) => (
          <Label key={key} className="flex items-center gap-2 font-normal">
            <Checkbox checked={checked[key]} onCheckedChange={(value) => setChecked({ ...checked, [key]: value === true })} />
            {t(key === 'tested' ? 'actions.checkTested' : 'actions.checkReviewed')}
          </Label>
        ))}
        <Button
          className="mt-1 self-start"
          disabled={!canDecide || !checked.tested || !checked.reviewed || decided({ deliveryId: item.delivery.id, requestId: request.id })}
          onClick={() => void send(item.delivery.id, { type: 'approve', requestId: request.id })}
        >
          {t('actions.approve')}
        </Button>
      </fieldset>
      <div className="flex flex-col gap-2 border-t pt-4">
        <Label htmlFor="feedback">{t('actions.feedback')}</Label>
        <Textarea
          id="feedback"
          aria-describedby="feedback-hint"
          maxLength={FEEDBACK_MAX_LENGTH}
          value={feedback}
          onChange={(event) => setFeedback(event.target.value)}
        />
        <p id="feedback-hint" className="text-muted-foreground text-xs">
          {t('actions.feedbackHint')}
        </p>
        <Button
          variant="outline"
          className="self-start"
          disabled={!canDecide || !feedback.trim() || decided({ deliveryId: item.delivery.id, requestId: request.id })}
          onClick={() => void send(item.delivery.id, { type: 'reject', requestId: request.id, feedback: feedback.trim() })}
        >
          {t('actions.reject')}
        </Button>
      </div>
    </div>
  );
}

function Request({ item }: { item: ActionItem }) {
  const { t } = useTranslation();
  const { send, canDecide, decided } = useControlCenter();
  const { delivery, kind } = item;
  const simple = (type: 'resume' | 'reconcile' | 'complete') => (
    <Button
      className="self-start"
      disabled={!canDecide || decided({ deliveryId: delivery.id, revision: delivery.revision })}
      onClick={() => void send(delivery.id, { type, revision: delivery.revision })}>
      {t(`actions.${type}`)}
    </Button>
  );
  return (
    <Card>
      <CardHeader>
        <p className="text-muted-foreground text-xs">
          {t('actions.delivery', { id: delivery.id })} · {delivery.projectId} · <StateLabel delivery={delivery} />
        </p>
        <CardTitle>
          <h2>{t(`actions.kind.${kind}`)}</h2>
        </CardTitle>
        <p className="text-muted-foreground text-sm">{t(`actions.help.${kind}`, { cycle: delivery.cycle })}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {delivery.reason && <p className="bg-muted rounded-md p-3 text-sm break-all">{delivery.reason}</p>}
        <SelectTarget item={item} />
        <ValidateCorrection item={item} />
        {kind === 'allow-more-corrections' && (
          <Button
            className="self-start"
            disabled={!canDecide || decided({ deliveryId: delivery.id, requestId: item.id })}
            onClick={() => void send(delivery.id, { type: 'allow-more-corrections', requestId: item.id })}
          >
            {t('actions.allow')}
          </Button>
        )}
        {(kind === 'resume' || kind === 'reconcile' || kind === 'complete') && simple(kind)}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <Link to={`/deliveries/${delivery.id}`} className="text-sm underline">
            {t('actions.openDelivery')}
          </Link>
          <CancelButton delivery={delivery} />
        </div>
      </CardContent>
    </Card>
  );
}

export function ActionCenter() {
  const { t } = useTranslation();
  const eventLabel = useEventLabel();
  const navigate = useNavigate();
  const { actionId } = useParams();
  const { snapshot } = useControlCenter();
  const deliveries = snapshot?.deliveries ?? [];
  const items = actionItems(deliveries);
  const selected = items.find((item) => item.id === actionId);
  const history = decisions(deliveries);
  const first = items[0]?.id;

  // Pin the selection in the URL. It never moves by itself to another request,
  // so a click cannot land on a decision that just took this one's place.
  useEffect(() => {
    if (!actionId && first) void navigate(`/actions/${first}`, { replace: true });
  }, [actionId, first, navigate]);

  return (
    <>
      <PageHeader eyebrow={t('actions.eyebrow')} title={t('actions.title')} subtitle={t('actions.subtitle')} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card className="gap-0 pb-0">
          <CardHeader className="pb-3">
            <CardTitle className="flex justify-between">
              <h2>{t('actions.inbox')}</h2>
              <span className="text-muted-foreground text-xs font-normal">
                {t('actions.pending')}: {items.filter((item) => item.required).length}
              </span>
            </CardTitle>
          </CardHeader>
          <ul className="divide-y border-t">
            {items.length === 0 && <li className="text-muted-foreground p-4 text-sm">{t('actions.emptyBody')}</li>}
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/actions/${item.id}`}
                  aria-current={item.id === actionId ? 'true' : undefined}
                  className={cn('hover:bg-muted block border-l-2 border-transparent px-4 py-3', item.id === actionId && 'border-primary bg-muted')}
                >
                  <span className="block text-sm font-semibold">{t(`actions.kind.${item.kind}`)}</span>
                  <span className="text-muted-foreground text-xs">
                    <span className="font-mono">{item.delivery.id}</span>
                    {!item.required && ` · ${t('actions.optional')}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <div>
          {selected ? (
            // Keyed by request, so a checklist never carries over to another one.
            <Request key={selected.id} item={selected} />
          ) : (
            <Card>
              <CardContent className="flex flex-col items-start gap-3">
                <p className="text-sm">{actionId ? t('actions.gone') : t('actions.emptyTitle')}</p>
                {actionId && first && (
                  <Button asChild variant="outline">
                    <Link to={`/actions/${first}`}>{t('actions.next')}</Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      <Card className="mt-5">
        <CardHeader>
          <CardTitle>
            <h2>{t('actions.history')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 && <p className="text-muted-foreground text-sm">{t('actions.historyNone')}</p>}
          <ol className="divide-y">
            {history.slice(0, 30).map((decision, index) => (
              <li key={index} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 break-all">
                  <Link to={`/deliveries/${decision.deliveryId}`} className="font-mono text-xs underline">
                    {decision.deliveryId}
                  </Link>{' '}
                  {eventLabel(decision.type)}
                  {decision.detail && <span className="text-muted-foreground font-mono text-xs"> {decision.detail}</span>}
                </span>
                <time className="text-muted-foreground text-xs">{formatDateTime(decision.at)}</time>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </>
  );
}

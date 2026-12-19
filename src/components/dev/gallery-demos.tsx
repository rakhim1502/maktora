'use client';

/**
 * DEVELOPMENT FIXTURES ONLY. Interactive demos for /dev/components.
 * Sample data here is clearly labelled and never used by product code.
 */
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { WAX_COLORS } from '@/components/envelope/tokens';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { TextAreaField } from '@/components/ui/field';
import { OptionRows } from '@/components/ui/option-rows';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SwatchGroup } from '@/components/ui/swatch-group';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';

export function LoadingButtonDemo() {
  const t = useTranslations('devGallery.buttons');
  const [loading, setLoading] = useState(false);
  return (
    <Button
      loading={loading}
      loadingLabel={t('primaryLoading')}
      onClick={() => {
        setLoading(true);
        window.setTimeout(() => setLoading(false), 1800);
      }}
      data-testid="loading-demo"
    >
      {t('primary')}
    </Button>
  );
}

export function SelectionDemos() {
  const t = useTranslations('devGallery.selection');
  const [occasion, setOccasion] = useState<'anniversary' | 'birthday'>('anniversary');
  const [notify, setNotify] = useState(true);
  const [device, setDevice] = useState<'phone' | 'tablet' | 'desktop'>('phone');
  const [reaction, setReaction] = useState<'cried' | 'call'>('cried');
  const [wax, setWax] = useState<keyof typeof WAX_COLORS>('burgundy');

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-10">
      <OptionRows
        name="occasion"
        legend={t('occasionLegend')}
        value={occasion}
        onValueChange={setOccasion}
        options={[
          { value: 'anniversary', label: t('anniversary') },
          { value: 'birthday', label: t('birthday') },
        ]}
      />
      <div className="flex flex-col gap-3.5">
        <span className="eyebrow">{t('notifyOnOpen')}</span>
        <Switch checked={notify} onCheckedChange={setNotify} label={t('notifyOnOpen')} />
        <Checkbox label={t('notifyOnOpen')} defaultChecked />
      </div>
      <div className="flex flex-col gap-3.5">
        <span className="eyebrow">{t('deviceLegend')}</span>
        <SegmentedControl
          name="device"
          legend={t('deviceLegend')}
          value={device}
          onValueChange={setDevice}
          options={[
            { value: 'phone', label: t('phone') },
            { value: 'tablet', label: t('tablet') },
            { value: 'desktop', label: t('desktop') },
          ]}
        />
        <div role="group" aria-label={t('reactionLegend')} className="flex flex-wrap gap-2">
          <Chip pressed={reaction === 'cried'} onClick={() => setReaction('cried')}>
            {t('reactionCried')}
          </Chip>
          <Chip pressed={reaction === 'call'} onClick={() => setReaction('call')}>
            {t('reactionCall')}
          </Chip>
        </div>
      </div>
      <div className="flex flex-col gap-3.5">
        <SwatchGroup
          name="wax"
          legend={t('waxLegend')}
          value={wax}
          onValueChange={setWax}
          options={[
            { value: 'burgundy', label: t('waxBurgundy'), color: WAX_COLORS.burgundy },
            { value: 'garnet', label: t('waxGarnet'), color: WAX_COLORS.garnet },
            { value: 'gold', label: t('waxGold'), color: WAX_COLORS.gold },
            { value: 'ink', label: t('waxInk'), color: WAX_COLORS.ink },
          ]}
        />
        <span className="text-[13px] text-ink-muted">{t('swatchNote')}</span>
      </div>
    </div>
  );
}

export function CounterFieldDemo() {
  const t = useTranslations('devGallery.fields');
  const max = 280;
  const [value, setValue] = useState('');
  return (
    <TextAreaField
      label={t('messageLabel')}
      help={t('messageHelp', { count: max - value.length })}
      maxLength={max}
      value={value}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}

export function FeedbackDemos() {
  const t = useTranslations('devGallery.feedback');
  const tCommon = useTranslations('common');
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-start gap-3">
      <Button
        variant="secondary"
        onClick={() =>
          toast({
            message: t('toastMessage'),
            action: {
              label: tCommon('undo'),
              onAction: () => toast({ message: t('toastUndone') }),
            },
          })
        }
      >
        {t('toastButton')}
      </Button>
      <Button variant="neutral" onClick={() => setOpen(true)}>
        {t('dialogButton')}
      </Button>
      <p role="status" className="m-0 min-h-5 text-[13px] text-ink-muted">
        {result}
      </p>
      <ConfirmDialog
        open={open}
        onClose={() => {
          setOpen(false);
          setResult(t('dialogResultKept'));
        }}
        onConfirm={async () => {
          setDeleting(true);
          await new Promise((resolve) => window.setTimeout(resolve, 900));
          setDeleting(false);
          setOpen(false);
          setResult(t('dialogResultDeleted'));
        }}
        loading={deleting}
        eyebrow={t('dialogEyebrow')}
        title={t('dialogTitle', { title: t('dialogSampleTitle') })}
        body={t('dialogBody')}
        cancelLabel={t('dialogKeep')}
        confirmLabel={t('dialogConfirm')}
        confirmLoadingLabel={tCommon('loading')}
      />
    </div>
  );
}

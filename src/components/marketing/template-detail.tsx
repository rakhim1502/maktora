'use client';

import { useTranslations } from 'next-intl';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Envelope } from '@/components/envelope';
import { WAX_COLORS } from '@/components/envelope/tokens';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SwatchGroup } from '@/components/ui/swatch-group';
import { useToast } from '@/components/ui/toast';
import type { TemplateTheme } from '@/features/templates/catalog';
import { useFavourite } from '@/features/templates/favourites';
import { WAX_KEYS, type WaxKey } from '@/features/templates/wax';
import { cn } from '@/lib/utils/cn';

/**
 * Interactive parts of the template detail page (A4). The page itself is a
 * Server Component; these islands share the chosen wax through context so
 * the preview (left column) and the wax picker (right column) stay in sync.
 */

const WaxContext = createContext<{ wax: WaxKey; setWax: (wax: WaxKey) => void } | null>(null);

function useWax() {
  const context = useContext(WaxContext);
  if (!context) throw new Error('useWax must be used inside <TemplateWaxProvider>');
  return context;
}

export function TemplateWaxProvider({
  initialWax,
  children,
}: {
  initialWax: WaxKey;
  children: ReactNode;
}) {
  const [wax, setWax] = useState<WaxKey>(initialWax);
  return <WaxContext.Provider value={{ wax, setWax }}>{children}</WaxContext.Provider>;
}

type Stage = 'sealed' | 'open' | 'letter';
type Device = 'phone' | 'desktop';

/** The live preview: the recipient's three moments, on a phone or a desktop. */
export function TemplatePreview({ name, theme }: { name: string; theme: TemplateTheme }) {
  const t = useTranslations('templates.detail');
  const { wax } = useWax();
  const [stage, setStage] = useState<Stage>('sealed');
  const [device, setDevice] = useState<Device>('phone');

  return (
    <div className="flex flex-col gap-6 bg-linen grain p-[clamp(16px,2.4vw,28px)] tablet:min-h-[760px]">
      <div className="flex flex-wrap justify-between gap-3">
        <SegmentedControl<Stage>
          name="template-preview-stage"
          legend={t('stageLabel')}
          quietFrame
          value={stage}
          onValueChange={setStage}
          options={(['sealed', 'open', 'letter'] as const).map((value) => ({
            value,
            label: t(`stages.${value}`),
          }))}
        />
        <SegmentedControl<Device>
          name="template-preview-device"
          legend={t('deviceLabel')}
          quietFrame
          value={device}
          onValueChange={setDevice}
          options={(['phone', 'desktop'] as const).map((value) => ({
            value,
            label: t(`devices.${value}`),
          }))}
        />
      </div>

      <div className="flex flex-1 items-center justify-center py-4">
        <div
          role="region"
          aria-label={t('previewLabel', { name })}
          className={cn(
            'flex items-center justify-center bg-ivory grain shadow-[0_30px_50px_-30px_rgb(41_37_34/0.6)]',
            device === 'phone'
              ? 'aspect-[1/2] w-[min(300px,100%)] rounded-[42px] border-[9px] border-ink p-[22px]'
              : 'h-[380px] w-full max-w-[560px] rounded-[6px] border border-t-[22px] border-ink/30 border-t-ink px-[clamp(20px,10%,120px)] py-7',
          )}
        >
          {/* `key` restarts the gentle rise each time the stage changes. */}
          <div
            key={stage}
            className="flex w-full animate-[toast-in_0.5s_var(--ease-paper)_both] flex-col items-center"
          >
            {stage === 'sealed' ? (
              <div className="flex w-full flex-col items-center gap-[18px] text-center">
                <span className="text-[10px] tracking-[0.2em] text-gold-ink uppercase">
                  {t('previewFor')}
                </span>
                <span className="font-serif text-[40px] leading-none italic">
                  {t('previewName')}
                </span>
                <button
                  type="button"
                  onClick={() => setStage('open')}
                  className="w-[86%] cursor-pointer border-0 bg-transparent p-0"
                >
                  {/* The artwork (and its "L" monogram) is decoration; the button is named by its sr-only text. */}
                  <span aria-hidden className="block">
                    <Envelope
                      paper={theme.paper}
                      liner={theme.liner}
                      sealColor={WAX_COLORS[wax]}
                      monogram="L"
                      label={null}
                    />
                  </span>
                  <span className="sr-only">{t('openSeal')}</span>
                </button>
                <span className="text-[12px] text-ink-muted">{t('tapSeal')}</span>
              </div>
            ) : null}

            {stage === 'open' ? (
              <button
                type="button"
                onClick={() => setStage('letter')}
                className="w-[86%] cursor-pointer border-0 bg-transparent p-0"
              >
                <span aria-hidden className="block">
                  <Envelope paper={theme.paper} liner={theme.liner} open label={null} />
                </span>
                <span className="sr-only">{t('readLetter')}</span>
              </button>
            ) : null}

            {stage === 'letter' ? (
              <div className="flex w-full flex-col gap-3 bg-paper grain p-[26px] shadow-[0_18px_30px_-24px_rgb(41_37_34/0.5)]">
                <span className="font-serif text-[24px] italic">{t('sampleGreeting')}</span>
                <span className="font-serif text-[17px] leading-[1.55]">{t('sampleBody')}</span>
                <span className="font-script text-[30px] text-burgundy">
                  {t('sampleSignature')}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <p className="m-0 text-center text-[12px] text-ink-muted">{t('sampleNote')}</p>
    </div>
  );
}

/** "Mum": the four waxes, with the chosen one named underneath. */
export function WaxPicker() {
  const t = useTranslations('templates.detail');
  const { wax, setWax } = useWax();

  return (
    <div className="flex flex-col gap-3">
      <span aria-hidden className="text-small font-medium">
        {t('waxLabel')}
      </span>
      <SwatchGroup<WaxKey>
        name="template-wax"
        legend={t('waxLegend')}
        hideLegend
        value={wax}
        onValueChange={setWax}
        options={WAX_KEYS.map((key) => ({
          value: key,
          label: t(`wax.${key}`),
          color: WAX_COLORS[key],
        }))}
      />
      <span aria-live="polite" className="text-small text-ink-muted">
        {t('waxNote', { wax: t(`wax.${wax}`) })}
      </span>
    </div>
  );
}

/**
 * "Sevimlilarga saqlash" — a toggle kept on this device until accounts exist.
 * The label itself states the current state ("save" / "saved"), so the button
 * carries no aria-pressed: both together would announce the state twice.
 */
export function FavouriteButton({ slug }: { slug: string }) {
  const t = useTranslations('templates.detail');
  const { toast } = useToast();
  const { isFavourite, toggle } = useFavourite(slug);

  return (
    <Button
      variant="secondary"
      size="lg"
      className="px-[22px] tracking-normal"
      onClick={() => {
        if (!toggle()) toast({ message: t('saveFailed') });
      }}
    >
      {isFavourite ? t('saved') : t('save')}
    </Button>
  );
}

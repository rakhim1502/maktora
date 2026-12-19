import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Envelope, WaxSeal } from '@/components/envelope';
import { Eyebrow, Numeral, richText } from '@/components/marketing/primitives';
import { ButtonLink } from '@/components/ui/button-link';
import { QuietLink } from '@/components/ui/quiet-link';
import { MAX_PHOTOS_PER_LETTER } from '@/config/plans';
import { routes } from '@/config/routes';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/**
 * How it works (A2) — design-reference/HowItWorks.dc.html.
 * Five chapters, each a section with an anchor the header index links to.
 */

const CHAPTERS = [
  { key: 'write', id: 'ch1', numeral: 'I' },
  { key: 'wrap', id: 'ch2', numeral: 'II' },
  { key: 'seal', id: 'ch3', numeral: 'III' },
  { key: 'send', id: 'ch4', numeral: 'IV' },
  { key: 'open', id: 'ch5', numeral: 'V' },
] as const;

type ChapterKey = (typeof CHAPTERS)[number]['key'];

const twoColumns =
  'grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] items-center gap-[clamp(48px,7vw,80px)]';
const sectionPad = 'gutter py-[clamp(72px,9vw,104px)]';

export function HowItWorksHeader() {
  const t = useTranslations('howItWorks');
  return (
    <header className="mx-auto grid max-w-[1280px] grid-cols-[repeat(auto-fit,minmax(min(460px,100%),1fr))] items-end gap-16 gutter pt-[clamp(64px,8vw,96px)] pb-[clamp(56px,7vw,88px)]">
      <div className="flex flex-col gap-7">
        <Eyebrow>{t('eyebrow')}</Eyebrow>
        <h1 className="m-0 font-serif text-[clamp(48px,5.8vw,88px)] leading-none font-normal tracking-[-0.01em] text-balance">
          {t.rich('title', richText())}
        </h1>
        <p className="m-0 max-w-[500px] text-[18px] leading-[1.65] text-ink-muted">{t('intro')}</p>
      </div>
      <nav aria-label={t('chaptersLabel')}>
        <ol className="m-0 flex list-none flex-col border-t border-ink p-0">
          {CHAPTERS.map(({ key, id, numeral }) => (
            <li key={key}>
              <a
                href={`#${id}`}
                className="flex min-h-[52px] items-baseline gap-6 border-b border-ink/16 py-3 font-serif text-[clamp(22px,2.2vw,26px)] text-ink no-underline transition-colors duration-200 hover:text-burgundy"
              >
                <span aria-hidden className="w-11 shrink-0 text-[18px] text-gold-ink">
                  {numeral}
                </span>
                {t(`chapters.${key}.nav`)}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </header>
  );
}

function ChapterText({
  chapter,
  tone = 'light',
  values,
}: {
  chapter: ChapterKey;
  tone?: 'light' | 'linen' | 'dark';
  values?: Record<string, number>;
}) {
  const t = useTranslations('howItWorks.chapters');
  const numeral = CHAPTERS.find((c) => c.key === chapter)!.numeral;
  return (
    <div className="flex flex-col gap-[22px]">
      <Numeral tone={tone}>{numeral}</Numeral>
      <h2 className="m-0 font-serif text-[clamp(38px,4vw,48px)] leading-[1.05] font-normal">
        {t.rich(`${chapter}.title`, richText(tone === 'dark' ? 'dark' : 'light'))}
      </h2>
      <p
        className={cn(
          'm-0 max-w-[440px] text-[16px] leading-[1.75]',
          tone === 'light' && 'text-ink-muted',
          tone === 'linen' && 'text-ink-soft',
          tone === 'dark' && 'text-ivory/84',
        )}
      >
        {t(`${chapter}.body`, values ?? {})}
      </p>
    </div>
  );
}

/** I — the editor, drawn as a sheet with its few tools. */
export function ChapterWrite() {
  const t = useTranslations('howItWorks.editorMock');
  return (
    <section
      id="ch1"
      className={cn(
        'mx-auto max-w-[1280px] scroll-mt-6 border-t border-ink/14',
        sectionPad,
        twoColumns,
      )}
    >
      <ChapterText chapter="write" />
      <figure
        aria-label={t('label')}
        className="m-0 flex flex-col gap-[18px] border border-ink/14 bg-paper grain px-[clamp(24px,4vw,56px)] py-[clamp(32px,4vw,48px)] shadow-[0_30px_50px_-36px_rgb(41_37_34/0.45)] tablet:rotate-1"
      >
        <div
          aria-hidden
          className="flex flex-wrap gap-[18px] border-b border-ink/12 pb-4 text-small text-ink-muted"
        >
          <strong className="text-ink">B</strong>
          <em>I</em>
          <span>{t('pause')}</span>
          <span>{t('signature')}</span>
          <span className="ml-auto">{t('words')}</span>
        </div>
        <p className="m-0 font-serif text-[clamp(19px,2vw,22px)] leading-[1.6]">{t('line1')}</p>
        <div
          aria-hidden
          className="flex items-center gap-3 text-label tracking-label text-gold-ink uppercase"
        >
          <span className="h-px flex-1 bg-gold" />
          {t('pauseMark')}
          <span className="h-px flex-1 bg-gold" />
        </div>
        <p className="m-0 font-serif text-[clamp(19px,2vw,22px)] leading-[1.6]">{t('line2')}</p>
      </figure>
    </section>
  );
}

const PAPERS = [
  { key: 'porcelain', paper: '#F1EADF', liner: '#642B3B', seal: '#642B3B', offset: '' },
  { key: 'night', paper: '#2F2A27', liner: '#B49A70', seal: '#B49A70', offset: 'mt-10' },
  { key: 'rose', paper: '#E8D6D0', liner: '#642B3B', seal: '#292522', offset: '' },
  { key: 'ivory', paper: '#F5F0E7', liner: '#292522', seal: '#7A2E40', offset: 'mt-10' },
] as const;

/** II — four papers and waxes on linen. */
export function ChapterWrap() {
  const t = useTranslations('howItWorks.papers');
  return (
    <section id="ch2" className={cn('scroll-mt-6 bg-linen grain', sectionPad)}>
      <div className={cn('mx-auto max-w-[1280px]', twoColumns)}>
        <ul className="m-0 grid list-none grid-cols-2 gap-7 p-0">
          {PAPERS.map((p) => (
            <li key={p.key} className={cn('flex flex-col gap-2.5', p.offset)}>
              <Envelope
                paper={p.paper}
                liner={p.liner}
                sealColor={p.seal}
                monogram="L"
                label={null}
              />
              <span className="text-[12px] text-ink-muted">{t(p.key)}</span>
            </li>
          ))}
        </ul>
        <ChapterText chapter="wrap" tone="linen" values={{ photos: MAX_PHOTOS_PER_LETTER }} />
      </div>
    </section>
  );
}

/** III — the lock: a secret question, the opening time and the link's life. */
export function ChapterSeal() {
  const t = useTranslations('howItWorks.lockCard');
  const facts = [
    ['opensLabel', 'opensValue'],
    ['timeLabel', 'timeValue'],
    ['expiryLabel', 'expiryValue'],
  ] as const;
  return (
    <section id="ch3" className={cn('mx-auto max-w-[1280px] scroll-mt-6', sectionPad, twoColumns)}>
      <ChapterText chapter="seal" />
      <div className="flex flex-col border border-ink bg-paper">
        <div className="flex flex-col gap-3 border-b border-ink/16 px-[clamp(22px,3vw,36px)] py-8">
          <span className="text-label tracking-label text-gold-ink uppercase">
            {t('questionLabel')}
          </span>
          <span className="font-serif text-[clamp(26px,2.6vw,30px)] italic">{t('question')}</span>
          <span className="text-[14px] text-ink-muted">{t('answers')}</span>
        </div>
        <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-6 px-[clamp(22px,3vw,36px)] py-8">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1.5">
              <dt className="text-label tracking-label text-gold-ink uppercase">{t(label)}</dt>
              <dd className="m-0 font-serif text-[26px]">{t(value)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** IV — the link, as it arrives in a chat: nothing gives the secret away. */
export function ChapterSend() {
  const t = useTranslations('howItWorks.chatMock');
  return (
    <section id="ch4" className={cn('on-dark scroll-mt-6 bg-ink grain text-ivory', sectionPad)}>
      <div className={cn('mx-auto max-w-[1280px]', twoColumns)}>
        <ChapterText chapter="send" tone="dark" />
        <figure aria-label={t('label')} className="m-0 flex max-w-[420px] flex-col gap-3.5">
          <p className="m-0 max-w-[300px] self-end rounded-[16px_16px_4px_16px] bg-[#3A3431] px-4 py-3.5 text-[15px] leading-normal">
            {t('message')}
          </p>
          <div className="w-[min(300px,100%)] self-end overflow-hidden rounded-[16px_16px_4px_16px] bg-[#3A3431]">
            <div className="flex h-[140px] items-center justify-center bg-burgundy grain">
              <div className="w-16">
                <WaxSeal color="#B49A70" />
              </div>
            </div>
            <div className="flex flex-col gap-1 px-4 py-3">
              <span className="text-[14px] font-medium">{t('previewTitle')}</span>
              <span className="text-[12px] text-ivory/70">{t('previewMeta')}</span>
            </div>
          </div>
        </figure>
      </div>
    </section>
  );
}

/** V — the recipient's ceremony in four stills, each opening the sample letter. */
export function ChapterOpen() {
  const t = useTranslations('howItWorks');
  const ts = useTranslations('howItWorks.stages');

  const stills: ReadonlyArray<{ key: string; label: string; ground: string; art: ReactNode }> = [
    {
      key: 'seal',
      label: ts('seal'),
      ground: 'bg-linen',
      art: <Envelope paper="#F1EADF" monogram="L" label={null} />,
    },
    {
      key: 'opening',
      label: ts('opening'),
      ground: 'bg-rose',
      art: <Envelope paper="#F1EADF" open label={null} />,
    },
    {
      key: 'letter',
      label: ts('letter'),
      ground: 'bg-linen',
      art: (
        <div className="flex h-full flex-col gap-2.5 bg-paper grain p-6 font-serif text-[17px] leading-normal shadow-[0_20px_40px_-28px_rgb(41_37_34/0.5)]">
          <em className="text-[22px]">{ts('letterGreeting')}</em>
          <span>{ts('letterLine')}</span>
          <span className="mt-auto font-script text-[30px] text-burgundy">
            {ts('letterSignature')}
          </span>
        </div>
      ),
    },
    {
      key: 'surprise',
      label: ts('surprise'),
      ground: 'grain bg-burgundy text-ivory',
      art: (
        <span className="block text-center font-serif text-[30px] leading-[1.2] italic">
          {ts('surpriseLine')}
        </span>
      ),
    },
  ];

  return (
    <section
      id="ch5"
      className={cn('mx-auto flex max-w-[1280px] scroll-mt-6 flex-col gap-14', sectionPad)}
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] items-end gap-[clamp(32px,7vw,80px)]">
        <div className="flex flex-col gap-[22px]">
          <Numeral>V</Numeral>
          <h2 className="m-0 font-serif text-[clamp(38px,4vw,48px)] leading-[1.05] font-normal">
            {t.rich('chapters.open.title', richText())}
          </h2>
        </div>
        <p className="m-0 max-w-[460px] text-[16px] leading-[1.75] text-ink-muted">
          {t('chapters.open.body')}
        </p>
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-8 p-0">
        {stills.map((still) => (
          <li key={still.key}>
            <Link
              href={routes.sampleLetter}
              className="group flex flex-col gap-3.5 text-ink no-underline hover:text-ink"
            >
              <div
                aria-hidden
                className={cn(
                  'flex aspect-[3/4] items-center justify-center grain p-7',
                  still.ground,
                )}
              >
                <div className={cn('w-full', still.key === 'letter' && 'h-full')}>{still.art}</div>
              </div>
              <span className="link-underline font-serif text-[24px]">{still.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HowItWorksClosing() {
  const t = useTranslations('howItWorks');
  return (
    <section className="flex flex-col items-center gap-8 border-t border-ink/14 bg-linen gutter py-[clamp(80px,9vw,112px)] text-center">
      <h2 className="m-0 max-w-[760px] font-serif text-[clamp(40px,4.6vw,68px)] leading-[1.02] font-normal text-balance">
        {t.rich('closingTitle', richText())}
      </h2>
      <div className="flex flex-wrap items-center justify-center gap-7">
        <ButtonLink href={routes.create} size="lg" className="px-[34px]">
          {t('closingCta')}
        </ButtonLink>
        <QuietLink href={routes.faq} arrow>
          {t('closingFaq')}
        </QuietLink>
      </div>
    </section>
  );
}

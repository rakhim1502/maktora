import { useTranslations } from 'next-intl';
import { Eyebrow, richText } from '@/components/marketing/primitives';
import { TemplateCard } from '@/components/marketing/template-card';
import { QuietLink } from '@/components/ui/quiet-link';
import { routes } from '@/config/routes';
import { getTemplate, type TemplateSlug } from '@/features/templates/catalog';
import { cn } from '@/lib/utils/cn';

/** The four templates A1 shows, with the design's staggered drop. */
const PREVIEW: ReadonlyArray<{ slug: TemplateSlug; offset: string }> = [
  { slug: 'oq-ahd', offset: '' },
  { slug: 'nokturn', offset: 'tablet:mt-14' },
  { slug: 'atirgul-albomi', offset: 'tablet:mt-4' },
  { slug: 'zigir-maktub', offset: 'tablet:mt-[72px]' },
];

/** A1 §5 — "Har bir tuyg‘u uchun o‘z qog‘ozi." */
export function CollectionPreview() {
  const t = useTranslations('home');
  const tItems = useTranslations('templates.items');

  return (
    <section className="mx-auto max-w-[1280px] gutter pt-[clamp(88px,10vw,128px)] pb-[clamp(80px,9vw,112px)]">
      <div className="mb-16 flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-3.5">
          <Eyebrow>{t('collectionEyebrow')}</Eyebrow>
          <h2 className="m-0 font-serif text-[clamp(40px,4.4vw,64px)] leading-none font-normal">
            {t.rich('collectionTitle', richText())}
          </h2>
        </div>
        <QuietLink href={routes.templates} arrow>
          {t('allTemplates')}
        </QuietLink>
      </div>

      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] items-start gap-x-10 gap-y-12 p-0">
        {PREVIEW.map(({ slug, offset }) => {
          const template = getTemplate(slug);
          if (!template) return null;
          return (
            <li key={slug} className={cn(offset)}>
              <TemplateCard
                slug={slug}
                theme={template.theme}
                name={tItems(`${slug}.name`)}
                tags={tItems(`${slug}.tags`)}
                tilt
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

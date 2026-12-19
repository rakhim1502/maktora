import { HomeHero } from '@/components/marketing/home-hero';
import { ClosingCta } from '@/components/marketing/home/closing-cta';
import { CollectionPreview } from '@/components/marketing/home/collection-preview';
import { OccasionsRibbon } from '@/components/marketing/home/occasions-ribbon';
import { PhoneSection } from '@/components/marketing/home/phone-section';
import { RecipientPromise } from '@/components/marketing/home/recipient-promise';
import { Ritual } from '@/components/marketing/home/ritual';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';

/** Home (A1) — design-reference/Main.dc.html, top to bottom. */
export default async function HomePage({ params }: { params: LocaleParams }) {
  await resolveLocaleParam(params);
  return (
    <>
      <HomeHero />
      <OccasionsRibbon />
      <Ritual />
      <RecipientPromise />
      <CollectionPreview />
      <PhoneSection />
      <ClosingCta />
    </>
  );
}

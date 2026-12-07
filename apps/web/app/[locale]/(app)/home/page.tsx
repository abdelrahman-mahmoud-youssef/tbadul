import { getTranslations } from 'next-intl/server';
import { HomeHero } from '@/features/home/home-hero';
import { currentSession } from '@/lib/session';

export default async function HomePage() {
  const [t, session] = await Promise.all([getTranslations('home'), currentSession()]);
  return (
    <HomeHero
      exchange={session?.exchange === true}
      greeting={t('greeting', { name: session?.user.name ?? '' })}
    />
  );
}

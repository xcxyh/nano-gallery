import Gallery from '@/components/Gallery';
import { getSessionAction } from '@/app/actions';
import { getGalleryFirstPage } from '@/utils/gallery-templates';
import { listPersonalImageProviders } from '@/utils/personal-image-keys';

export default async function Home() {
  const [templates, user] = await Promise.all([
    getGalleryFirstPage().catch(() => null),
    getSessionAction(),
  ]);
  const providers = user ? await listPersonalImageProviders(user.id).catch(() => []) : [];

  return <Gallery initialTemplates={templates} initialUser={user} initialProviders={providers} />;
}

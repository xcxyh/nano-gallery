import Gallery from '@/components/Gallery';
import { getSessionAction } from '@/app/actions';
import { getGalleryFirstPage, listPublicTemplates } from '@/utils/gallery-templates';
import { listPersonalImageProviders } from '@/utils/personal-image-keys';
import { subscriptionPreviewEnabled } from '@/utils/subscription-preview';
import { hasTemplateMembership } from '@/utils/template-membership';
import { listSiteImageOptions } from '@/utils/image-settings';

export default async function Home() {
  const localRemixPreview = process.env.NODE_ENV === 'development' && process.env.GALLERY_LOCAL_PREVIEW === '1';
  const [templates, user, siteImageOptions] = await Promise.all([
    (localRemixPreview ? listPublicTemplates() : getGalleryFirstPage()).catch(() => null),
    getSessionAction(),
    listSiteImageOptions(localRemixPreview),
  ]);
  const [providers, canEditTemplates] = user ? await Promise.all([
    listPersonalImageProviders(user.id).catch(() => []),
    hasTemplateMembership(user.id, user.role).catch(() => false),
  ]) : [[], false] as const;

  return <Gallery initialTemplates={templates} initialUser={user} initialProviders={[...providers]} siteImageOptions={siteImageOptions} canEditTemplates={canEditTemplates} showMembershipPreview={subscriptionPreviewEnabled()}
    localRemixPreview={localRemixPreview} />;
}

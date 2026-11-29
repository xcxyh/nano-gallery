const publicBase = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
const publicBucket = publicBase ? publicBase + '/storage/v1/object/public/images/' : null;

export function galleryMediaSource(source: string) {
  if (!publicBucket || !source.startsWith(publicBucket)) return null;
  const url = new URL(source);
  const bucket = new URL(publicBucket);
  const path = url.pathname.slice(bucket.pathname.length);
  return path ? '/media/gallery/' + path : null;
}

export async function GET(_request: Request, { params }: { params: { path: string[] } }) {
  const path = params.path;
  if (!path.length || path.some(part => !part || part === '.' || part === '..' || /[/\\]/.test(part))) {
    return new Response(null, { status: 404 });
  }

  const publicBase = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
  const base = process.env.GALLERY_INTERNAL_STORAGE_URL || (publicBase && publicBase + '/storage/v1');
  if (!base) return new Response(null, { status: 503 });
  try {
    const response = await fetch(base.replace(/\/+$/, '') + '/object/public/images/' + path.map(encodeURIComponent).join('/'), {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    const type = response.headers.get('content-type');
    if (!response.ok || !type || !/^image\/(png|jpeg|webp|avif|gif|heic|heif)(;|$)/i.test(type)) {
      await response.body?.cancel();
      return new Response(null, { status: response.status === 404 ? 404 : 502 });
    }
    return new Response(response.body, { headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=86400',
    } });
  } catch {
    return new Response(null, { status: 502 });
  }
}

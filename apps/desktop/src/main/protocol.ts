import { protocol } from 'electron';
import type { Library } from './library';
import { readPage } from './archive';
import type { Streams } from './streams';

export const SCHEME = 'yomu';

export function registerSchemePrivileges() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true },
    },
  ]);
}

/**
 * Serves archive pages without extracting them to disk:
 *   yomu://page/<comicId>/<index>
 *   yomu://cover/<comicId>
 *   yomu://stream/<sessionId>/<index>  (fetched from the download link)
 */
export function handlePages(library: Library, streams: Streams) {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    const [id, index] = url.pathname.split('/').filter(Boolean);
    if (!id) return new Response('Not found', { status: 404 });
    try {
      const comic = library.get(id);
      const image =
        url.host === 'stream'
          ? await streams.page(id, Number(index))
          : !comic
            ? undefined
            : url.host === 'cover'
              ? await library.cover(comic)
              : url.host === 'page'
                ? await readPage(comic.filePath, Number(index))
                : undefined;
      if (!image) return new Response('Not found', { status: 404 });
      return new Response(new Uint8Array(image.data), {
        headers: {
          'Content-Type': image.mimeType,
          'Cache-Control': 'private, max-age=31536000, immutable',
        },
      });
    } catch (error) {
      return new Response((error as Error).message, { status: 500 });
    }
  });
}

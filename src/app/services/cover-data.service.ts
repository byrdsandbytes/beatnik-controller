import { Injectable } from '@angular/core';

export const COVER_PLACEHOLDER = 'assets/placeholder/cover_art_placeholder.svg';

@Injectable({
  providedIn: 'root'
})
export class CoverDataService {

  constructor() { }

  convertCoverDataBase64(coverData: string, extension: string): string {
    if (!coverData) {
      return '';
    }
    // If it's already a data URL, return as-is
    if (coverData.startsWith('data:')) {
      return coverData;
    }

    const ext = (extension || '').toLowerCase().replace('.', '');
    const mimeType =
      ext === 'svg' ? 'image/svg+xml' :
        ext === 'jpg' ? 'image/jpeg' :
          `image/${ext || 'png'}`;

    const trimmed = coverData.trim();

    // Some APIs return raw SVG markup instead of base64
    if (ext === 'svg' && trimmed.startsWith('<svg')) {
      return `data:${mimeType};utf8,${encodeURIComponent(trimmed)}`;
    }

    return `data:${mimeType};base64,${trimmed.replace(/\s/g, '')}`;
  }

  /**
   * Best image for a stream's cover: embedded art, then the art URL, then the placeholder.
   *
   * Snapcast serves cached covers from its own web server (`/__image_cache?name=…`) and builds the URL with
   * its own hostname (e.g. `beatnik-server`), which a phone may not resolve. Those URLs are pointed at
   * `serverHost`, the address this app is connected to. An empty cache name means there is no cover.
   */
  coverSrc(metadata: { artData?: { data?: string; extension?: string } | null; artUrl?: string | null } | null | undefined,
           serverHost?: string | null): string {
    const artData = metadata?.artData;
    if (artData?.data) {
      return this.convertCoverDataBase64(artData.data, artData.extension ?? '');
    }
    const artUrl = this.resolveArtUrl(metadata?.artUrl, serverHost);
    return artUrl || COVER_PLACEHOLDER;
  }

  private resolveArtUrl(artUrl: string | null | undefined, serverHost?: string | null): string {
    if (!artUrl) {
      return '';
    }
    let url: URL;
    try {
      url = new URL(artUrl);
    } catch {
      return '';
    }
    if (url.pathname.endsWith('/__image_cache')) {
      if (!url.searchParams.get('name')) {
        return '';
      }
      if (serverHost) {
        url.hostname = serverHost;
      }
    }
    return url.toString();
  }

  onCoverImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith(COVER_PLACEHOLDER)) {
      img.src = COVER_PLACEHOLDER;
    }
  }
}

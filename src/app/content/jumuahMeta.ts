/**
 * Title and description for /jumuah, shared by the page and the edge function
 * that writes them into the HTML for search engines and link previews.
 *
 * Wording is deliberate: use the words Muslims search with (Jumuah, Jummah,
 * khutbah, masjid) and not the ones outsiders would ("mosque", "Islamic
 * gathering"). For the same reason the page lists cities rather than street
 * addresses, and must not carry schema.org Event markup, which would put these
 * times in Google's public event listings.
 */
export function jumuahMeta(regionLabel?: string): { title: string; description: string } {
  const where = regionLabel ?? 'Tampa Bay & Orlando';
  return {
    title: regionLabel
      ? `${regionLabel} Jumuah (Jummah) Times — Khutbah by Masjid | Daimun`
      : `Jumuah (Jummah) Times — ${where} Masjids | Daimun`,
    description:
      `Jummah khutbah times at masjids across ${where} in one list, including second and third Jumuahs. ` +
      'Find the one you can make, or share the list.',
  };
}

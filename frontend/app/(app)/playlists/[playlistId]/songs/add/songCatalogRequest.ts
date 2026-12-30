import { CreateSongRequest, SongDTO } from "@/hooks/models";
import { UNCHOSEN_CARD_COLOR } from "@/lib/card-color";

const UNKNOWN_ARTIST_LABEL = "Unknown artist";

export function buildCreateSongRequestFromCatalog(
  song: SongDTO,
): CreateSongRequest {
  return {
    youtubeId: song.youtubeId,
    title: song.title,
    artist: song.artists[0]?.name ?? UNKNOWN_ARTIST_LABEL,
    releaseYear: song.releaseYear,
    color: song.color ?? UNCHOSEN_CARD_COLOR.slice(1),
    country: song.country,
  };
}

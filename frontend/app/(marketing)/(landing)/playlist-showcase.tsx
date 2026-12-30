import Image, { type StaticImageData } from "next/image";

import { playlistTitleColor } from "@/lib/playlist-colors";
import { pluralize } from "@/lib/pluralize";
import cityLights from "./covers/city-lights.webp";
import danceFloor from "./covers/dance-floor.webp";
import garage from "./covers/garage.webp";
import hand from "./covers/hand.webp";
import highway from "./covers/highway.webp";
import mixer from "./covers/mixer.webp";
import palms from "./covers/palms.webp";
import pines from "./covers/pines.webp";
import skater from "./covers/skater.webp";
import stage from "./covers/stage.webp";
import sunsetCar from "./covers/sunset-car.webp";
import windows from "./covers/windows.webp";

const COVER_SIDE_PIXELS = 288;
const COVER_SIZES = "84px";

interface ShowcasePlaylist {
  name: string;
  color: string;
  songCount: number;
  tiltClass: string;
  covers: StaticImageData[];
}

const SHOWCASE_PLAYLISTS: ShowcasePlaylist[] = [
  { name: "Road trip", color: "fab387", songCount: 24, tiltClass: "playlist-tilt-left", covers: [highway, sunsetCar, pines, palms] },
  { name: "90s night", color: "89b4fa", songCount: 48, tiltClass: "playlist-tilt-center", covers: [skater, garage, windows, stage] },
  { name: "House party", color: "f5c2e7", songCount: 36, tiltClass: "playlist-tilt-right", covers: [hand, danceFloor, cityLights, mixer] },
];

// The playlist card of the app with invented covers made of CC0 photos. Real album art belongs to the artists and labels.
export function PlaylistShowcase() {
  return (
    <div className="highlight-visual playlist-showcase" aria-hidden="true">
      {SHOWCASE_PLAYLISTS.map((playlist) => (
        <div key={playlist.name} className={`lib-panel lib-playlist-card showcase-playlist ${playlist.tiltClass}`}>
          <div className="showcase-covers">
            {playlist.covers.map((cover, coverIndex) => <Image key={coverIndex} src={cover} alt="" width={COVER_SIDE_PIXELS} height={COVER_SIDE_PIXELS} sizes={COVER_SIZES} />)}
          </div>
          <div className="lib-playlist-meta">
            <div className="lib-card-name" style={{ color: playlistTitleColor(playlist.color) }}>{playlist.name}</div>
            <div className="lib-card-meta"><span className="lib-muted">{pluralize(playlist.songCount, "song")}</span></div>
          </div>
        </div>
      ))}
    </div>
  );
}

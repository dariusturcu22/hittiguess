"use client";

import { use } from "react";
import { ImportFromPlaylistConfirmContent } from "./ImportFromPlaylistConfirmContent";

interface PageProps {
  params: Promise<{ playlistId: string; sourceId: string }>;
}

export default function ImportFromPlaylistConfirmPage({ params }: PageProps) {
  const { playlistId: rawDestId, sourceId: rawSourceId } = use(params);
  return (
    <ImportFromPlaylistConfirmContent
      destinationPlaylistId={parseInt(rawDestId)}
      sourcePlaylistId={parseInt(rawSourceId)}
    />
  );
}

"use client";

import { use } from "react";
import { ImportFromPlaylistSelectContent } from "./ImportFromPlaylistSelectContent";

interface PageProps {
  params: Promise<{ playlistId: string }>;
}

export default function ImportFromPlaylistSelectPage({ params }: PageProps) {
  const { playlistId: rawId } = use(params);
  return (
    <ImportFromPlaylistSelectContent
      destinationPlaylistId={parseInt(rawId)}
    />
  );
}

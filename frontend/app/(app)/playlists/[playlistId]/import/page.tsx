"use client";

import { use } from "react";
import { ImportChooseSourceContent } from "./ImportChooseSourceContent";

interface PageProps {
  params: Promise<{ playlistId: string }>;
}

export default function ImportChooseSourcePage({ params }: PageProps) {
  const { playlistId: rawId } = use(params);
  return <ImportChooseSourceContent playlistId={parseInt(rawId)} />;
}

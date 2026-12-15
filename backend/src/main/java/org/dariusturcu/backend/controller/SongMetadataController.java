package org.dariusturcu.backend.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.ai.AiResponse;
import org.dariusturcu.backend.model.song.SongMetadataLookupRequest;
import org.dariusturcu.backend.service.SongMetadataService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/metadata")
@RequiredArgsConstructor
@Tag(name = "Song Metadata", description = "Fetches song metadata from YouTube and music databases")
public class SongMetadataController {
    private final SongMetadataService songMetadataService;

    @Operation(summary = "Fetch song metadata from a YouTube URL")
    @PostMapping("/song")
    public ResponseEntity<AiResponse> lookUpSongMetadata(@Valid @RequestBody SongMetadataLookupRequest request) {
        AiResponse response = songMetadataService.fetchMetadata(request.youtubeUrl());
        return ResponseEntity.ok(response);
    }
}

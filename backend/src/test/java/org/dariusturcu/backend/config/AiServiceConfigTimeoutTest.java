package org.dariusturcu.backend.config;

import com.sun.net.httpserver.HttpServer;
import org.dariusturcu.backend.exception.PlaylistImportException;
import org.dariusturcu.backend.model.ai.AiResponse;
import org.dariusturcu.backend.observability.CorrelationIdPropagatingInterceptor;
import org.dariusturcu.backend.service.ImportQuotaService;
import org.dariusturcu.backend.service.PlaylistExpansionService;
import org.dariusturcu.backend.service.SongCatalogService;
import org.dariusturcu.backend.service.SongMetadataService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

/**
 * A stub server that accepts the request and never answers must end in a handled error once the read timeout passes.
 */
class AiServiceConfigTimeoutTest {

    private static final String STUB_PATH = "/";
    private static final String BASE_URL_TEMPLATE = "http://%s:%d";
    private static final String INTERNAL_API_KEY = "timeout-test-internal-key";
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);
    private static final Duration READ_TIMEOUT = Duration.ofMillis(300);
    private static final Duration SLOW_TIMEOUT_UPPER_BOUND = Duration.ofSeconds(5);
    private static final long STUB_HOLD_SECONDS = 10;
    private static final int STUB_BACKLOG = 0;
    private static final int STUB_STOP_DELAY_SECONDS = 0;
    private static final String PLAYLIST_ID = "PLaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    private static final String YOUTUBE_ID = "dQw4w9WgXcQ";
    private static final String ERROR_STATUS = "ERROR";

    private HttpServer stubServer;
    private ExecutorService stubExecutor;
    private final CountDownLatch releaseStub = new CountDownLatch(1);
    private RestClient aiServiceRestClient;

    @BeforeEach
    void startSlowStub() throws IOException {
        stubServer = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), STUB_BACKLOG);
        stubServer.createContext(STUB_PATH, exchange -> {
            try {
                releaseStub.await(STUB_HOLD_SECONDS, TimeUnit.SECONDS);
            } catch (InterruptedException interruption) {
                Thread.currentThread().interrupt();
            } finally {
                exchange.close();
            }
        });
        stubExecutor = Executors.newCachedThreadPool();
        stubServer.setExecutor(stubExecutor);
        stubServer.start();
        String baseUrl = BASE_URL_TEMPLATE.formatted(
                stubServer.getAddress().getAddress().getHostAddress(), stubServer.getAddress().getPort());
        aiServiceRestClient = new AiServiceConfig().aiServiceRestClient(
                baseUrl, INTERNAL_API_KEY, CONNECT_TIMEOUT, READ_TIMEOUT, new CorrelationIdPropagatingInterceptor());
    }

    @AfterEach
    void stopStub() {
        releaseStub.countDown();
        stubServer.stop(STUB_STOP_DELAY_SECONDS);
        stubExecutor.shutdownNow();
    }

    @Test
    void aHungAiServiceEndsTheCallWithATimeoutInsteadOfWaitingForever() {
        long startNanos = System.nanoTime();

        assertThatThrownBy(() -> aiServiceRestClient.get().uri("/health").retrieve().toBodilessEntity())
                .isInstanceOf(ResourceAccessException.class)
                .hasRootCauseInstanceOf(SocketTimeoutException.class);

        assertThat(Duration.ofNanos(System.nanoTime() - startNanos)).isLessThan(SLOW_TIMEOUT_UPPER_BOUND);
    }

    @Test
    void metadataResolutionReportsAControlledErrorWhenTheAiServiceHangs() {
        SongMetadataService songMetadataService = new SongMetadataService(aiServiceRestClient, mock(SongCatalogService.class), mock(ImportQuotaService.class));

        AiResponse response = songMetadataService.resolveByYoutubeId(YOUTUBE_ID);

        assertThat(response.status()).isEqualTo(ERROR_STATUS);
        assertThat(response.content()).isNull();
    }

    @Test
    void fastTierCallsReturnNoResultWhenTheAiServiceHangs() {
        SongMetadataService songMetadataService = new SongMetadataService(aiServiceRestClient, mock(SongCatalogService.class), mock(ImportQuotaService.class));

        assertThat(songMetadataService.identifyByYoutubeId(YOUTUBE_ID)).isEmpty();
    }

    @Test
    void playlistExpansionRaisesTheHandledImportExceptionWhenTheAiServiceHangs() {
        PlaylistExpansionService playlistExpansionService = new PlaylistExpansionService(aiServiceRestClient);

        assertThatThrownBy(() -> playlistExpansionService.expandPlaylist(PLAYLIST_ID))
                .isInstanceOf(PlaylistImportException.class);
    }
}

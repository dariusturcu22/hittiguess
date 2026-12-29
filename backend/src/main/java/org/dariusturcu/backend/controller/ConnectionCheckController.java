package org.dariusturcu.backend.controller;

import org.springframework.messaging.simp.annotation.SubscribeMapping;
import org.springframework.stereotype.Controller;

// Answers a client that asks if its socket still works. The simple broker sends no receipts,
// so the answer to this subscription is the only prompt reply that a client can request.
@Controller
public class ConnectionCheckController {

    static final String CONNECTION_ALIVE = "alive";

    @SubscribeMapping("/connection-check")
    public String answer() {
        return CONNECTION_ALIVE;
    }
}

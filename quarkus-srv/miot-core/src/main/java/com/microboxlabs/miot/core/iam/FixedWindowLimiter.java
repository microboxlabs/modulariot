package com.microboxlabs.miot.core.iam;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Allows {@code limit} calls per key in each fixed window. In memory: each instance counts on its own. */
public final class FixedWindowLimiter {

    private static final int PRUNE_ABOVE = 10_000;

    private record Window(Instant start, int count) {
    }

    private final int limit;
    private final Duration window;
    private final Clock clock;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();
    private volatile Instant nextPrune = Instant.MIN;

    public FixedWindowLimiter(int limit, Duration window, Clock clock) {
        this.limit = limit;
        this.window = window;
        this.clock = clock;
    }

    /** Counts one call for {@code key}; false when the key has used its calls in the current window. */
    public boolean tryAcquire(String key) {
        Instant now = clock.instant();
        if (windows.size() > PRUNE_ABOVE && !now.isBefore(nextPrune)) {
            nextPrune = now.plus(window);
            windows.values().removeIf(w -> expired(w, now));
        }
        Window w = windows.compute(key, (k, old) -> old == null || expired(old, now)
                ? new Window(now, 1)
                : new Window(old.start(), old.count() + 1));
        return w.count() <= limit;
    }

    private boolean expired(Window w, Instant now) {
        return !now.isBefore(w.start().plus(window));
    }
}

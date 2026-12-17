package com.microboxlabs.miot.core.billing;

import com.microboxlabs.miot.core.product.ProductRefused;
import java.util.List;

/** One page of a list: {@code page} counts from 0; {@code total} counts every match. */
public record Page<T>(List<T> items, long total, int page, int size) {

    public static final int DEFAULT_SIZE = 50;
    public static final int MAX_SIZE = 200;

    /** The page and size asked for, defaulted and bounded; 400 for a negative page or a size out of range. */
    public static int[] bounds(Integer page, Integer size) {
        int p = page == null ? 0 : page;
        int s = size == null ? DEFAULT_SIZE : size;
        if (p < 0 || s < 1 || s > MAX_SIZE) {
            throw ProductRefused.badRequest("page is 0 or more; size is 1 to " + MAX_SIZE);
        }
        return new int[] {p, s};
    }

    /** The page {@code page} of {@code all}. */
    public static <T> Page<T> of(List<T> all, int page, int size) {
        int from = (int) Math.min((long) page * size, all.size());
        int to = Math.min(from + size, all.size());
        return new Page<>(List.copyOf(all.subList(from, to)), all.size(), page, size);
    }
}

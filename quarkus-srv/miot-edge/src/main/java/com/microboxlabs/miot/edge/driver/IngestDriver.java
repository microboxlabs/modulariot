package com.microboxlabs.miot.edge.driver;

import cl.streamhub.gps.model.AssetTrackingData;
import java.util.List;

/**
 * Converts one provider's input into canonical frames.
 *
 * @param <T> the provider's parsed and validated input
 */
public interface IngestDriver<T> {

    /** Versioned input format, such as {@code zonar.v1}. Also the {@code format} tag of the metrics. */
    String format();

    Class<T> inputType();

    /**
     * @return the frames to publish; empty when the input is valid but carries nothing to publish
     * @throws Rejection when the input cannot become a frame
     */
    List<AssetTrackingData> map(T input);

    /** Request id of the envelope, at most 32 characters. */
    String requestId(T input);

    /** Paths in the provider payload of the values that the frame checks reject. */
    SourcePaths sourcePaths(T input);

    DriverDescriptor descriptor();
}

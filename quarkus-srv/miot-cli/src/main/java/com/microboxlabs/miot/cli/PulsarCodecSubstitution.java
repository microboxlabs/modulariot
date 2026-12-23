package com.microboxlabs.miot.cli;

import com.oracle.svm.core.annotate.Alias;
import com.oracle.svm.core.annotate.RecomputeFieldValue;
import com.oracle.svm.core.annotate.TargetClass;
import com.oracle.svm.core.annotate.TargetElement;

// Use Pulsar's UTF-8 fallback. Its Unsafe path assumes HotSpot's String layout.
@TargetClass(className = "org.apache.pulsar.common.api.proto.LightProtoCodec")
final class PulsarCodecSubstitution {
    private PulsarCodecSubstitution() {}

    @Alias
    @TargetElement(name = "HAS_UNSAFE")
    @RecomputeFieldValue(kind = RecomputeFieldValue.Kind.Reset, isFinal = true)
    static boolean hasUnsafe;
}

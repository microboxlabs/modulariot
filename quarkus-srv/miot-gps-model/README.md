# miot-gps-model

GPS frame model of ModularIoT: `EnvelopedMessage`, `AssetTrackingData` and the metrics envelope. The Java package is `cl.streamhub.gps.model`, the namespace of the JSON schema on the Pulsar topic `asset-positions`.

## Use it

```xml
<dependency>
    <groupId>com.microboxlabs.miot</groupId>
    <artifactId>miot-gps-model</artifactId>
    <version>2.0.0</version>
</dependency>
```

| Requirement | Minimum |
| --- | --- |
| Java | 17 |
| Quarkus (if used) | 3.0 (Jakarta namespace) |
| Jackson | 2.x |
| Bean Validation | Jakarta Validation 3.0 |

The jar has a Jandex index, so a Quarkus app validates the model's constraints without `quarkus.index-dependency`. `quarkus-core` and `microprofile-openapi-api` are `provided`: a Quarkus app already has them, and a plain Java app runs without them.

## Release

The version is set in this module's `pom.xml`, separately from the modulith version. `miot-gps-model.version` in `quarkus-srv/pom.xml` must hold the same value; the build fails otherwise.

1. Set the new version in both places and merge to `trunk`.
2. Tag and push:

```bash
git tag -a "miot-gps-model@v2.0.0" -m "miot-gps-model@v2.0.0"
git push origin "miot-gps-model@v2.0.0"
```

The tag starts `.github/workflows/publish-miot-gps-model.yaml`, which refuses a tag that does not match the pom version and publishes to Maven Central.

Check the release build locally without signing:

```bash
./mvnw -B -pl miot-gps-model -Prelease verify -Dgpg.skip=true
```

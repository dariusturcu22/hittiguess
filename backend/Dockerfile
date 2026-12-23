FROM eclipse-temurin:25-jdk-alpine@sha256:22edbb1021420ae6e248519d1af07577742314d67d4c60fcbb2e285b7e47fa78 AS build
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
# The wrapper downloads Maven on first use, and that download sometimes fails.
ARG MAVEN_DOWNLOAD_ATTEMPTS=5
ARG MAVEN_RETRY_DELAY_SECONDS=15
RUN for attempt in $(seq "$MAVEN_DOWNLOAD_ATTEMPTS"); do \
      ./mvnw -B dependency:go-offline && exit 0; \
      sleep "$MAVEN_RETRY_DELAY_SECONDS"; \
    done; exit 1
COPY src src
RUN ./mvnw -B clean package -DskipTests

FROM eclipse-temurin:25-jre-alpine@sha256:69c2a26e9894016e274c880fa542956d005b3755f84db765145185e87405bd89
WORKDIR /app
RUN addgroup -S spring && adduser -S spring -G spring
COPY --from=build /app/target/*.jar app.jar
USER spring
EXPOSE 8080
# Names the release in error reports.
ARG SOURCE_REVISION=local
ENV SENTRY_RELEASE=${SOURCE_REVISION}
ENV APP_ENV_REQUIRED=true
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "-jar", "app.jar"]

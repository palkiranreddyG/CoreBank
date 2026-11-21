# ==============================================================================
# Stage 1: Builder — Compile & Package with Maven Wrapper on Temurin JDK 21
# ==============================================================================
FROM eclipse-temurin:21-jdk-jammy AS builder

WORKDIR /build

# Copy Maven Wrapper configuration and POM first for layer caching
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./

# Pre-fetch project dependencies offline
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B

# Copy application source code and package executable fat JAR
COPY src/ src/
RUN ./mvnw clean package -DskipTests -B

# ==============================================================================
# Stage 2: Runtime — Minimal JRE 21 with non-root security context
# ==============================================================================
FROM eclipse-temurin:21-jre-jammy AS runtime

WORKDIR /app

# Create dedicated unprivileged non-root user and group
RUN groupadd --system --gid 10001 corebank && \
    useradd --system --uid 10001 --gid corebank --shell /usr/sbin/nologin --home-dir /app corebank

# Install curl for container healthchecking
RUN apt-get update && \
    apt-get install -y --no-install-recommends curl && \
    rm -rf /var/lib/apt/lists/*

# Copy packaged JAR from builder stage with proper file ownership
COPY --from=builder --chown=corebank:corebank /build/target/*.jar /app/app.jar

# Container runtime configuration
ENV SPRING_PROFILES_ACTIVE=prod \
    SERVER_PORT=8080 \
    JAVA_OPTS="-XX:MaxRAMPercentage=70.0 -XX:+UseG1GC -XX:+ExitOnOutOfMemoryError"

# Expose standard service port
EXPOSE 8080

# Switch to unprivileged user
USER 10001:10001

# Healthcheck targeting Spring Boot Actuator endpoint
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:8080/actuator/health || exit 1

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]

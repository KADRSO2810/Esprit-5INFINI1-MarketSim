# ==============================================================================
# MarketSim Quant Backend — Multi-stage Dockerfile (Java 22 / Spring Boot 3.3)
# Optimisé pour Render Free (512 Mo RAM, ~0.1 CPU) & conteneurs non-root.
# ==============================================================================

# --- Stage 1 : Build Maven ---
FROM eclipse-temurin:22-jdk-alpine AS builder
WORKDIR /workspace

# Cache des dépendances Maven
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -B dependency:go-offline

# Compilation & packaging du fat JAR
COPY src/ src/
RUN ./mvnw -B -DskipTests package

# --- Stage 2 : Runtime JRE 22 minimaliste (non-root) ---
FROM eclipse-temurin:22-jre-alpine AS runtime
WORKDIR /app

# Utilisateur non-root dédié
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

COPY --from=builder /workspace/target/*.jar /app/app.jar
RUN chown appuser:appgroup /app/app.jar

USER appuser

# Bridage JVM calibré pour Render Free 512 Mo RAM (surchargeable via env)
ENV SPRING_PROFILES_ACTIVE=prod \
    PORT=8081 \
    JAVA_TOOL_OPTIONS="-Xms128m -Xmx240m -XX:MaxMetaspaceSize=112m -XX:ReservedCodeCacheSize=48m -Xss256k -XX:+UseSerialGC -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom"

EXPOSE 8081

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-8081}/api/health" >/dev/null 2>&1 || exit 1

ENTRYPOINT ["sh", "-c", "exec java -Dserver.port=${PORT:-8081} -jar /app/app.jar"]

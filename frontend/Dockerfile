# ==============================================================================
# Stage 1: Builder — Compile Angular Production Application on Node LTS
# ==============================================================================
FROM node:22-alpine AS builder

WORKDIR /app

# Copy dependency manifests first for layer caching
COPY package.json package-lock.json ./

# Install dependencies using clean reproducible install
RUN npm ci

# Copy project files and build production distribution
COPY . .
RUN npm run build -- --configuration production

# ==============================================================================
# Stage 2: Runtime — Serve with unprivileged NGINX (Non-Root)
# ==============================================================================
FROM nginxinc/nginx-unprivileged:alpine AS runtime

# Copy custom NGINX template for runtime envsubst substitution
COPY nginx.conf.template /etc/nginx/templates/default.conf.template

# Copy compiled Angular browser artifacts into NGINX webroot
COPY --from=builder /app/dist/corebank-frontend/browser /usr/share/nginx/html

# Default upstream backend URL (overridden in container runtime or docker-compose)
ENV BACKEND_URL=http://backend:8080

EXPOSE 8080

# Healthcheck testing frontend HTTP availability
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://localhost:8080/ || exit 1

CMD ["nginx", "-g", "daemon off;"]

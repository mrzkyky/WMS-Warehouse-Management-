# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
WORKDIR /app

# Install dependencies (supports repos with or without package-lock.json)
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    else \
      npm install --no-audit --no-fund; \
    fi

COPY . .

ENV NODE_OPTIONS="--max-old-space-size=2048"
RUN npm run lint && npm run build

FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

# Startup log banner so `docker logs` shows container readiness immediately on boot
RUN printf '#!/bin/sh\nset -e\necho "[$(date -Iseconds)] [WMS-PUSAT] Nginx PWA server starting on port 3000 (healthcheck: /healthz)"\necho "[$(date -Iseconds)] [WMS-PUSAT] Monitoring active: access -> stdout, error -> stderr"\n' \
    > /docker-entrypoint.d/99-wms-startup.sh && \
    chmod +x /docker-entrypoint.d/99-wms-startup.sh

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]

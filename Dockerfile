FROM node:20-alpine

WORKDIR /app

# Install production dependencies
COPY server/package*.json ./
RUN npm install --production

# Copy server source
COPY server/ ./

# Create data directories
RUN mkdir -p /data/storage /data/certs

# Environment defaults (override via docker-compose or -e flags)
ENV PORT=8443 \
    HTTP_PORT=8080 \
    USE_HTTPS=true \
    REDIRECT_HTTP=true \
    SSL_CERT=/data/certs/cert.pem \
    SSL_KEY=/data/certs/key.pem \
    DB_PATH=/data/users.db \
    STORAGE_PATH=/data/storage \
    REALM="LM Studio Cloud Drive"

VOLUME ["/data"]

EXPOSE 8443 8080

# Lightweight healthcheck
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD wget -qO- --no-check-certificate https://localhost:${PORT}/ > /dev/null 2>&1 || exit 1

CMD ["node", "server.js"]

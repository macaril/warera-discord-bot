FROM node:24-bookworm-slim

# Install CA certificates + Linux fonts required by @resvg/resvg-js PNG renderer
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    fontconfig \
    fonts-dejavu-core \
    fonts-liberation \
  && fc-cache -fv \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production \
    TZ=Asia/Jakarta \
    DEPLOY_COMMANDS_ON_START=true

# Install production dependencies (prebuilt Linux binaries for sharp & resvg-js)
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# Copy bot source code and default assets, and prepare persistent data volume owned by node
COPY src ./src
COPY assets ./assets
RUN mkdir -p /app/data && chown -R node:node /app

VOLUME ["/app/data"]
USER node

# Optionally sync Discord Slash Commands on boot, then start bot with PID 1 signal forwarding
CMD ["sh", "-c", "if [ \"$DEPLOY_COMMANDS_ON_START\" = \"true\" ]; then node --use-system-ca src/deploy-commands.js || echo 'Warning: Slash command deploy skipped, continuing startup...'; fi && exec node --use-system-ca src/index.js"]

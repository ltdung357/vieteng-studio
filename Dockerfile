FROM node:24-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY server.mjs ./
COPY src ./src
COPY data ./data
COPY public ./public

RUN mkdir -p /app/storage

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV DB_PATH=/app/storage/vieteng_web.db

EXPOSE 3000

CMD ["node", "server.mjs"]

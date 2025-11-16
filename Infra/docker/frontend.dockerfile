# ops/docker/frontend.Dockerfile
FROM node:22-alpine
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci
COPY frontend/ .
# Dev uses vite dev server; prod would build then serve via nginx

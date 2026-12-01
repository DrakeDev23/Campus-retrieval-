# Local development image: Vite dev server with the /api proxy (docker-compose.yml).
# Production builds are static files (`npm run build` -> dist/) served by any static host.
FROM node:22-alpine

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "3000"]

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787 DATA_DIR=/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist dist
COPY server server
COPY shared shared
COPY restaurants restaurants
# Not through npm, so the server itself hears the signal to stop and closes the database first.
CMD ["node", "--disable-warning=ExperimentalWarning", "--import", "tsx", "server/index.ts", "--with-pages"]

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787 DATA_FILE=/data/tables.json
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist dist
COPY server server
COPY shared shared
COPY restaurants restaurants
# Not through npm, so the server itself hears the signal to stop and saves the tables first.
CMD ["node", "--import", "tsx", "server/index.ts", "--with-pages"]

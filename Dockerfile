# Debian and not Alpine: Node.js supports glibc fully, and musl only as an experiment.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The server runs as another user than the one that owns these files, and the
# copied ones keep the modes they had on the machine that builds.
RUN npm run build && npm prune --omit=dev && chmod -R a+rX package.json dist

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The "node" user, by number, so that a host can see that it is not root.
USER 1000:1000
EXPOSE 3000
# Not `npm start`: npm would stand between `docker stop` and the server.
CMD ["node", "dist/server/main.js"]

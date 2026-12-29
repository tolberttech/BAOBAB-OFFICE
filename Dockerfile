FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/docs/package.json packages/docs/
COPY packages/calendar/package.json packages/calendar/
COPY packages/sheets/package.json packages/sheets/
COPY packages/slides/package.json packages/slides/
COPY packages/forms/package.json packages/forms/
COPY packages/plans/package.json packages/plans/
COPY packages/notes/package.json packages/notes/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --workspace @baobab/server --no-audit --no-fund && rm -rf node_modules/@tesseract.js-data node_modules/tesseract.js node_modules/tesseract.js-core node_modules/@mediapipe

# Ubuntu 24.04 for its LibreOffice 24.2, the version the PDF tests run with.
FROM ubuntu:24.04
# LibreOffice turns documents, spreadsheets and presentations into PDF. Carlito and Caladea take the space of Calibri and Cambria, so lines break where Word breaks them.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libstdc++6 libreoffice-writer libreoffice-calc libreoffice-impress libreoffice-math fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-noto-core && rm -rf /var/lib/apt/lists/* && useradd --create-home --user-group baobab
COPY --from=build /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/packages/docs packages/docs
COPY --from=build /app/packages/calendar packages/calendar
COPY --from=build /app/packages/sheets packages/sheets
COPY --from=build /app/packages/slides packages/slides
COPY --from=build /app/packages/forms packages/forms
COPY --from=build /app/packages/plans packages/plans
COPY --from=build /app/packages/notes packages/notes
COPY --from=build /app/apps/server apps/server
COPY --from=build /app/apps/web/dist apps/web/dist
RUN mkdir /data && chown baobab:baobab /data
USER baobab
EXPOSE 4100
HEALTHCHECK --interval=30s --start-period=20s CMD node -e "fetch('http://127.0.0.1:4100/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "apps/server/src/main.ts"]

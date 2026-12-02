# Local development container only. Production deployment requires the university security review.
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
RUN mkdir -p /app/uploads
EXPOSE 3000
CMD ["sh", "/app/tools/container-start.sh"]

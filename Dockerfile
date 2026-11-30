FROM node:22-bookworm-slim

WORKDIR /app

# The C++ validator bridge must be compiled inside the deployment image.
RUN apt-get update \
  && apt-get install -y --no-install-recommends g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .
RUN bash cpp/compile.sh && chmod +x cpp/build/student_validator

ENV NODE_ENV=production \
    PORT=10000 \
    CPP_BRIDGE_PATH=/app/cpp/build/student_validator

EXPOSE 10000
# The demo database is gitignored and excluded from the image, so seed it at boot.
CMD ["sh", "-c", "npm run db:init && npm start"]

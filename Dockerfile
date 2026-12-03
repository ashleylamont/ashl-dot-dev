FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS base
# The 1.4.5 base predates Debian's zlib and zstd security updates.
RUN apt-get update \
    && apt-get install -y --no-install-recommends --only-upgrade libzstd1 zlib1g \
    && rm -rf /var/lib/apt/lists/*

# Stage 1: Build the Astro app with Bun
FROM base AS builder
WORKDIR /app

# Copy package files (Bun uses bun.lockb for lock information)
COPY package.json bun.lockb ./

# Install dependencies using Bun
RUN bun install --frozen-lockfile

# Copy the rest of your application code
COPY . .

# Build the Astro app
RUN bun test tests/spotify.test.js && bun run build

# Stage 2: Run the built server bundle using Bun
FROM base AS runner
WORKDIR /app

# The SSR bundle externalizes some deps (e.g. `cookie`). Install the
# lockfile-pinned production deps so Bun doesn't auto-install the latest
# version of those packages at runtime.
COPY package.json bun.lockb ./
RUN bun install --frozen-lockfile --production

COPY --from=builder /app/dist ./dist

EXPOSE 4321

CMD ["sh", "-c", "HOST=:: PORT=4321 bun ./dist/server/entry.mjs"]

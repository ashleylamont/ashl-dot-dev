# Stage 1: Build the Astro app with Bun
FROM oven/bun:1.4.3 AS builder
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
FROM oven/bun:1.4.3 AS runner
WORKDIR /app

# The SSR bundle externalizes some deps (e.g. `cookie`). Install the
# lockfile-pinned production deps so Bun doesn't auto-install the latest
# version of those packages at runtime.
COPY package.json bun.lockb ./
RUN bun install --frozen-lockfile --production

COPY --from=builder /app/dist ./dist

EXPOSE 4321

CMD ["sh", "-c", "HOST=:: PORT=4321 bun ./dist/server/entry.mjs"]

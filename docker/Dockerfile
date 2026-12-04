FROM node:22-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY app/package*.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY app/server.js ./server.js
COPY app/public ./public
RUN addgroup -S hospital && adduser -S hospitalapp -G hospital \
    && mkdir -p /data \
    && chown -R hospitalapp:hospital /app /data
USER hospitalapp
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:3000/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "server.js"]

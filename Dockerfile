FROM node:24-alpine
WORKDIR /srv
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production DB_PATH=/data/ut.db SECURE_COOKIE=1
VOLUME /data
EXPOSE 3000
CMD ["npm", "start"]

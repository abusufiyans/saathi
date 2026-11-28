FROM nginx:alpine

# Static site only: no build step, no secrets, no env vars needed.
COPY src/ /usr/share/nginx/html

EXPOSE 80

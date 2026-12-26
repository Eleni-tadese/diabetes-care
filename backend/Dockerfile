# The recipe a hosting service follows to build and run the whole project as
# one program: the backend, which also serves the built website.
#
# Build it from the project's top folder:
#     docker build -f backend/Dockerfile -t diabetes-care .

# --- Step 1: build the website (React) into plain files ---------------------
FROM node:22-alpine AS website
WORKDIR /site
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- Step 2: the backend (Python), with the built website copied in ---------
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 \
    FLASK_DEBUG=0 \
    FRONTEND_DIST=/app/site
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=website /site/dist /app/site

# The host tells the program which port to listen on through PORT.
# One worker: the scheduled job and the demo clock live inside the program.
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "gunicorn wsgi:app --workers 1 --threads 8 --timeout 120 --bind 0.0.0.0:${PORT}"]

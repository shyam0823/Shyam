# ops/docker/backend.Dockerfile
FROM python:3.12-slim
WORKDIR /app/backend
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements/base.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
CMD ["gunicorn", "app.app.wsgi:application", "-b", "0.0.0.0:8000"]

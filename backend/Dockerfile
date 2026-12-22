
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    ENVIRONMENT=production

RUN apt-get update \
    && apt-get install -y --no-install-recommends libmagic1 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt constraints.txt ./
RUN pip install -r requirements.txt -c constraints.txt
COPY alembic.ini docker-entrypoint.sh ./
COPY alembic ./alembic
COPY app ./app
# local-storage: photo folder for STORAGE_BACKEND=local (development). Created here so a Docker volume mounted on it
# starts out owned by the app user.
RUN useradd --create-home --uid 10001 app && mkdir -p /app/local-storage && chown -R app /app
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health/ready', timeout=4).status == 200 else 1)"
ENTRYPOINT ["./docker-entrypoint.sh"]

FROM base AS test
USER root
ENV ENVIRONMENT=test
COPY requirements-dev.txt pyproject.toml ./
RUN pip install -r requirements-dev.txt -c constraints.txt
COPY tests ./tests
RUN chown -R app /app
USER app
ENTRYPOINT []
CMD ["sh", "-c", "ruff check . && pytest -q"]

FROM base AS runtime

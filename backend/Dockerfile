# Phase Diversity backend (FastAPI + Eric Gendron's core, used unmodified)
#
# Build from a checkout whose submodule is initialised:
#   git submodule update --init --recursive
FROM python:3.13-slim

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH=/app \
    MPLBACKEND=Agg \
    PIP_NO_CACHE_DIR=1

# Dependencies first for layer caching (all have manylinux wheels: no compiler needed)
COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

# Application code, including the core submodule (app/core)
COPY app/ ./app/

# Fail the build early if the submodule is missing (empty app/core) or not importable
RUN python -c "from app.core_loader import div; print('core OK:', div.__file__)"

# Unprivileged user (matplotlib needs a writable HOME for its cache)
RUN useradd --create-home --uid 10001 app
USER app

EXPOSE 8000

# No curl in the slim image: use Python's urllib
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/', timeout=5)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY app/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app/ .

# Ne rootként fusson az alkalmazás
RUN useradd --system --uid 1000 appuser \
 && mkdir -p /app/instance \
 && chown -R appuser /app
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')" || exit 1

# --preload: az adatbázis-táblák és a mintaadatok egyszer jönnek létre, nem workerenként
CMD ["gunicorn", "--preload", "--workers", "3", "--bind", "0.0.0.0:8000", "--access-logfile", "-", "app:app"]

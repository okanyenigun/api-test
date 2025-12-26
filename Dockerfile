FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# System deps (minimal). We'll add more only when needed.
RUN pip install --no-cache-dir --upgrade pip

COPY app/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY app /app/app

# "Production-ish" uvicorn settings (single process for now; we'll add workers later)
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

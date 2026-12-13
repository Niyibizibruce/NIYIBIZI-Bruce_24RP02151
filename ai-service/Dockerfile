FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 AI_SERVICE_HOST=0.0.0.0 AI_SERVICE_PORT=8001
WORKDIR /srv
COPY requirements-lite.txt ./
RUN pip install --no-cache-dir -r requirements-lite.txt
COPY app.py similarity_engine.py ./
RUN useradd --system --no-create-home appuser
USER appuser
EXPOSE 8001
CMD ["python", "app.py"]

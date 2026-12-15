FROM python:3.12-slim
WORKDIR /app
COPY api ./api
COPY data/demo-products.json ./data/demo-products.json
COPY docs ./docs
EXPOSE 8080
ENV PYTHONUNBUFFERED=1
USER 65534
CMD ["python", "api/server.py", "--host", "0.0.0.0", "--port", "8080"]

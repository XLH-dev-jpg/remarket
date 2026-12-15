FROM python:3.12-slim
WORKDIR /app
COPY docs/index.html docs/index.html
EXPOSE 8080
USER 65534
CMD ["python", "-m", "http.server", "8080", "--bind", "0.0.0.0", "--directory", "docs"]
